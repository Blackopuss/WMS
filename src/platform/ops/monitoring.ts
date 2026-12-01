import "server-only";

import { log } from "@/lib";
import { assertStaffPermission } from "@/platform/staff";

import { MonitoringError } from "./aws-http";
import { getMetricData, listMetrics, type MetricQuery } from "./cloudwatch";
import {
  instanceCredentials,
  instanceIdentity,
  resetInstanceMetadataCache,
} from "./imds";
import {
  cloudWatchEndpointFor,
  isValidInstanceId,
  isValidRegion,
  readMonitoringConfig,
} from "./monitoring-config";

export const MONITORING_WINDOWS = {
  "3": { hours: 3, periodSeconds: 300 },
  "24": { hours: 24, periodSeconds: 900 },
} as const;
export type MonitoringWindow = keyof typeof MONITORING_WINDOWS;
export const MONITORING_CACHE_MS = 60_000;
export const MONITORING_ERROR_CACHE_MS = 15_000;
const STALE_CREDENTIAL_CODES = new Set([
  "ExpiredToken",
  "InvalidClientTokenId",
  "UnrecognizedClientException",
]);

export type MetricKind =
  "cpu" | "network_in" | "network_out" | "status" | "memory" | "disk";

export type MetricSeries = {
  kind: MetricKind;
  unit: "percent" | "kb_per_second" | "check";
  points: { at: Date; value: number }[];
  detail: string | null;
};

export const MONITORING_REQUIREMENTS = [
  "Un rol de IAM en la instancia con la política de solo lectura de docs/MONITOREO.md (cloudwatch:GetMetricData y cloudwatch:ListMetrics).",
  "IMDSv2 obligatorio en la instancia (HttpTokens: required).",
  "MONITORING_DRIVER=cloudwatch en el .env.local del servidor y reiniciar la aplicación.",
  "La autorización de costos del fundador (GetMetricData se cobra por métrica pedida).",
  "Opcional: CloudWatch Agent en la instancia para ver memoria y disco.",
] as const;

export type MonitoringView =
  | { state: "forbidden" }
  | { state: "off"; requirements: readonly string[] }
  | { state: "invalid"; problem: string }
  | { state: "error"; reason: string; code: string; at: Date }
  | {
      state: "ok";
      region: string;
      instanceId: string;
      window: MonitoringWindow;
      periodSeconds: number;
      from: Date;
      to: Date;
      agent: boolean;
      series: MetricSeries[];
      at: Date;
    };

type CachedView = { key: string; expiresAt: number; view: MonitoringView };
let viewCache: CachedView | null = null;
let viewInFlight: { key: string; promise: Promise<MonitoringView> } | null =
  null;

export function resetMonitoringCaches(): void {
  viewCache = null;
  viewInFlight = null;
  resetInstanceMetadataCache();
}

export function isMonitoringWindow(value: unknown): value is MonitoringWindow {
  return typeof value === "string" && Object.hasOwn(MONITORING_WINDOWS, value);
}

const ERROR_REASONS: Record<string, string> = {
  MalformedResponse: "CloudWatch respondió algo que no se pudo leer.",
  NoInstanceRole:
    "La instancia no tiene un rol de IAM asignado; sin él no hay credenciales para leer CloudWatch.",
  MalformedCredentials:
    "El servicio de metadatos de la instancia respondió credenciales que no se pudieron leer.",
  AccessDenied:
    "AWS negó la lectura: al rol de la instancia le falta la política de solo lectura de CloudWatch.",
  AccessDeniedException:
    "AWS negó la lectura: al rol de la instancia le falta la política de solo lectura de CloudWatch.",
  UnrecognizedClientException:
    "AWS no reconoció las credenciales temporales de la instancia.",
  InvalidClientTokenId:
    "AWS no reconoció las credenciales temporales de la instancia.",
  ExpiredToken:
    "Las credenciales temporales de la instancia vencieron; se pedirán de nuevo.",
  SignatureDoesNotMatch: "AWS rechazó la firma de la consulta.",
  Throttling: "AWS limitó las consultas por ahora; intenta en unos minutos.",
  Timeout: "AWS no respondió a tiempo.",
  NetworkError:
    "No hubo conexión con AWS o con el servicio de metadatos de la instancia.",
  BadIdentity:
    "El servicio de metadatos respondió una región o instancia que no se reconoce.",
};

function reasonFor(error: MonitoringError): string {
  if (error.operation.startsWith("imds") && error.code === "NetworkError") {
    return "No respondió el servicio de metadatos de la instancia: la aplicación no corre en EC2, o IMDSv2 está apagado o limitado.";
  }
  if (error.operation.startsWith("imds") && error.status === 401) {
    return "El servicio de metadatos rechazó el token de IMDSv2.";
  }
  return (
    ERROR_REASONS[error.code] ??
    "No se pudieron leer las métricas de CloudWatch."
  );
}

function rate(points: { at: Date; value: number }[], periodSeconds: number) {
  return points.map((point) => ({
    at: point.at,
    value: point.value / 1024 / periodSeconds,
  }));
}

async function loadView(
  window: MonitoringWindow,
  now: Date,
): Promise<MonitoringView> {
  const config = readMonitoringConfig();
  if (config.driver === "off") {
    return { state: "off", requirements: MONITORING_REQUIREMENTS };
  }
  if (config.driver === "invalid") {
    return { state: "invalid", problem: config.problem };
  }
  try {
    let region = config.region;
    let instanceId = config.instanceId;
    if (!region || !instanceId) {
      const identity = await instanceIdentity(
        config.imdsEndpoint,
        config.timeoutMs,
        now.getTime(),
      );
      region ??= identity.region;
      instanceId ??= identity.instanceId;
    }
    if (!isValidRegion(region) || !isValidInstanceId(instanceId)) {
      throw new MonitoringError("imds-identity", null, "BadIdentity", false);
    }
    const credentials = await instanceCredentials(
      config.imdsEndpoint,
      config.timeoutMs,
      now.getTime(),
    );
    const target = {
      endpoint: config.cloudWatchEndpoint ?? cloudWatchEndpointFor(region),
      region,
      credentials,
      timeoutMs: config.timeoutMs,
    };
    const { hours, periodSeconds } = MONITORING_WINDOWS[window];
    const to = new Date(Math.floor(now.getTime() / 60_000) * 60_000);
    const from = new Date(to.getTime() - hours * 60 * 60 * 1000);
    const instance = [{ name: "InstanceId", value: instanceId }];
    const [memoryMetrics, diskMetrics] = await Promise.all([
      listMetrics(target, {
        namespace: "CWAgent",
        metricName: "mem_used_percent",
        dimensions: instance,
      }),
      listMetrics(target, {
        namespace: "CWAgent",
        metricName: "disk_used_percent",
        dimensions: instance,
      }),
    ]);
    const memory = memoryMetrics[0] ?? null;
    const disk =
      diskMetrics.find((metric) =>
        metric.dimensions.some((d) => d.name === "path" && d.value === "/"),
      ) ??
      diskMetrics[0] ??
      null;
    const queries: MetricQuery[] = [
      {
        id: "cpu",
        namespace: "AWS/EC2",
        metricName: "CPUUtilization",
        dimensions: instance,
        stat: "Average",
        periodSeconds,
      },
      {
        id: "netin",
        namespace: "AWS/EC2",
        metricName: "NetworkIn",
        dimensions: instance,
        stat: "Sum",
        periodSeconds,
      },
      {
        id: "netout",
        namespace: "AWS/EC2",
        metricName: "NetworkOut",
        dimensions: instance,
        stat: "Sum",
        periodSeconds,
      },
      {
        id: "status",
        namespace: "AWS/EC2",
        metricName: "StatusCheckFailed",
        dimensions: instance,
        stat: "Maximum",
        periodSeconds,
      },
    ];
    if (memory) {
      queries.push({
        id: "mem",
        namespace: "CWAgent",
        metricName: "mem_used_percent",
        dimensions: memory.dimensions,
        stat: "Average",
        periodSeconds,
      });
    }
    if (disk) {
      queries.push({
        id: "disk",
        namespace: "CWAgent",
        metricName: "disk_used_percent",
        dimensions: disk.dimensions,
        stat: "Average",
        periodSeconds,
      });
    }
    const results = new Map(
      (await getMetricData(target, queries, from, to)).map((r) => [
        r.id,
        r.points,
      ]),
    );
    const pointsOf = (id: string) => results.get(id) ?? [];
    const diskPath =
      disk?.dimensions.find((d) => d.name === "path")?.value ?? null;
    const series: MetricSeries[] = [
      { kind: "cpu", unit: "percent", points: pointsOf("cpu"), detail: null },
      {
        kind: "network_in",
        unit: "kb_per_second",
        points: rate(pointsOf("netin"), periodSeconds),
        detail: null,
      },
      {
        kind: "network_out",
        unit: "kb_per_second",
        points: rate(pointsOf("netout"), periodSeconds),
        detail: null,
      },
      {
        kind: "status",
        unit: "check",
        points: pointsOf("status"),
        detail: null,
      },
    ];
    if (memory)
      series.push({
        kind: "memory",
        unit: "percent",
        points: pointsOf("mem"),
        detail: null,
      });
    if (disk)
      series.push({
        kind: "disk",
        unit: "percent",
        points: pointsOf("disk"),
        detail: diskPath ? diskPath.slice(0, 60) : null,
      });
    return {
      state: "ok",
      region,
      instanceId,
      window,
      periodSeconds,
      from,
      to,
      agent: Boolean(memory || disk),
      series,
      at: now,
    };
  } catch (error) {
    if (!(error instanceof MonitoringError)) throw error;
    if (STALE_CREDENTIAL_CODES.has(error.code)) resetInstanceMetadataCache();
    log.warn("monitoring.read_failed", {
      operation: error.operation,
      status: error.status,
      code: error.code,
    });
    return {
      state: "error",
      reason: reasonFor(error),
      code: error.code,
      at: now,
    };
  }
}

export async function getServerMonitoring(
  viewerUserId: string,
  window: MonitoringWindow = "3",
  now = new Date(),
): Promise<MonitoringView> {
  if (!(await assertStaffPermission(viewerUserId, "console.health.read"))) {
    return { state: "forbidden" };
  }
  const chosen = isMonitoringWindow(window) ? window : "3";
  const key = `${process.env.MONITORING_DRIVER ?? ""}|${chosen}`;
  if (
    viewCache &&
    viewCache.key === key &&
    viewCache.expiresAt > now.getTime()
  ) {
    return viewCache.view;
  }
  if (viewInFlight && viewInFlight.key === key) return viewInFlight.promise;
  const promise = loadView(chosen, now).then((view) => {
    if (view.state === "ok" || view.state === "error") {
      const lasts =
        view.state === "ok" ? MONITORING_CACHE_MS : MONITORING_ERROR_CACHE_MS;
      viewCache = { key, expiresAt: now.getTime() + lasts, view };
    }
    return view;
  });
  const flight = { key, promise };
  viewInFlight = flight;
  try {
    return await promise;
  } finally {
    if (viewInFlight === flight) viewInFlight = null;
  }
}
