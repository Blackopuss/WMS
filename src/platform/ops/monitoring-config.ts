export const MONITORING_DRIVERS = ["off", "cloudwatch"] as const;
export type MonitoringDriver = (typeof MONITORING_DRIVERS)[number];

export const IMDS_ADDRESS = "http://169.254.169.254";
export const DEFAULT_MONITORING_TIMEOUT_MS = 5_000;
export const MIN_MONITORING_TIMEOUT_MS = 500;
export const MAX_MONITORING_TIMEOUT_MS = 15_000;

const REGION = /^[a-z]{2}(-[a-z]+)+-[0-9]$/;
const INSTANCE_ID = /^i-[0-9a-f]{8,17}$/;
const LOOPBACK = new Set(["127.0.0.1", "localhost"]);

export type MonitoringConfig =
  | { driver: "off" }
  | { driver: "invalid"; problem: string }
  | {
      driver: "cloudwatch";
      region: string | null;
      instanceId: string | null;
      timeoutMs: number;
      imdsEndpoint: URL;
      cloudWatchEndpoint: URL | null;
    };

export function isValidRegion(value: string): boolean {
  return REGION.test(value);
}

export function isValidInstanceId(value: string): boolean {
  return INSTANCE_ID.test(value);
}

export function cloudWatchEndpointFor(region: string): URL {
  return new URL(`https://monitoring.${region}.amazonaws.com/`);
}

function testEndpoint(
  name: string,
  raw: string,
  env: NodeJS.ProcessEnv,
): URL | string {
  if (env.NODE_ENV === "production") {
    return `${name} solo se acepta fuera de producción`;
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return `${name} no es una dirección`;
  }
  if (
    url.protocol !== "http:" ||
    !LOOPBACK.has(url.hostname) ||
    url.username ||
    url.password ||
    (url.pathname !== "/" && url.pathname !== "") ||
    url.search ||
    url.hash
  ) {
    return `${name} solo puede apuntar a http://127.0.0.1 o http://localhost`;
  }
  return url;
}

export function readMonitoringConfig(
  env: NodeJS.ProcessEnv = process.env,
): MonitoringConfig {
  const value = (name: string) => (env[name] ?? "").trim();
  const driver = value("MONITORING_DRIVER") || "off";
  if (driver === "off") return { driver: "off" };
  if (driver !== "cloudwatch") {
    return {
      driver: "invalid",
      problem: "MONITORING_DRIVER debe ser «off» o «cloudwatch»",
    };
  }
  const region = value("MONITORING_REGION");
  if (region && !isValidRegion(region)) {
    return {
      driver: "invalid",
      problem: "MONITORING_REGION no es una región de AWS",
    };
  }
  const instanceId = value("MONITORING_INSTANCE_ID");
  if (instanceId && !isValidInstanceId(instanceId)) {
    return {
      driver: "invalid",
      problem: "MONITORING_INSTANCE_ID no es un id de instancia EC2",
    };
  }
  const timeout = value("MONITORING_TIMEOUT_MS");
  const timeoutMs = timeout ? Number(timeout) : DEFAULT_MONITORING_TIMEOUT_MS;
  if (
    !Number.isInteger(timeoutMs) ||
    timeoutMs < MIN_MONITORING_TIMEOUT_MS ||
    timeoutMs > MAX_MONITORING_TIMEOUT_MS
  ) {
    return {
      driver: "invalid",
      problem: `MONITORING_TIMEOUT_MS debe estar entre ${MIN_MONITORING_TIMEOUT_MS} y ${MAX_MONITORING_TIMEOUT_MS}`,
    };
  }
  let imdsEndpoint = new URL(IMDS_ADDRESS);
  const imdsRaw = value("MONITORING_IMDS_ENDPOINT");
  if (imdsRaw) {
    const parsed = testEndpoint("MONITORING_IMDS_ENDPOINT", imdsRaw, env);
    if (typeof parsed === "string")
      return { driver: "invalid", problem: parsed };
    imdsEndpoint = parsed;
  }
  let cloudWatchEndpoint: URL | null = null;
  const cloudWatchRaw = value("MONITORING_CLOUDWATCH_ENDPOINT");
  if (cloudWatchRaw) {
    const parsed = testEndpoint(
      "MONITORING_CLOUDWATCH_ENDPOINT",
      cloudWatchRaw,
      env,
    );
    if (typeof parsed === "string")
      return { driver: "invalid", problem: parsed };
    cloudWatchEndpoint = parsed;
  }
  return {
    driver: "cloudwatch",
    region: region || null,
    instanceId: instanceId || null,
    timeoutMs,
    imdsEndpoint,
    cloudWatchEndpoint,
  };
}
