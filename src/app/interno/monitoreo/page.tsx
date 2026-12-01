import Link from "next/link";
import { PageContainer, PageHeader } from "@/components/states";
import { cn } from "cn";
import { formatDateTime } from "@/lib";
import {
  MONITORING_WINDOWS,
  checkHealth,
  getServerMonitoring,
  isMonitoringWindow,
  type MetricSeries,
  type MonitoringView,
  type MonitoringWindow,
} from "@/platform/ops";
import { requireStaff } from "@/platform/staff";
import { HealthCard } from "../health-card";
import { Sparkline } from "./sparkline";
const SERIES_LABELS: Record<MetricSeries["kind"], string> = {
  cpu: "CPU",
  network_in: "Red de entrada",
  network_out: "Red de salida",
  status: "Verificación de estado",
  memory: "Memoria en uso",
  disk: "Disco en uso",
};
const WINDOW_LABELS: Record<MonitoringWindow, string> = {
  "3": "Últimas 3 horas",
  "24": "Últimas 24 horas",
};
const decimal = new Intl.NumberFormat("es-MX", { maximumFractionDigits: 1 });
function formatValue(series: MetricSeries, value: number): string {
  if (series.unit === "percent") return `${decimal.format(value)} %`;
  if (series.unit === "kb_per_second") return `${decimal.format(value)} KB/s`;
  return value > 0 ? "Falla" : "Correcto";
}
function SeriesCard({ series }: { series: MetricSeries }) {
  const last = series.points.at(-1);
  const values = series.points.map((point) => point.value);
  const max = values.length > 0 ? Math.max(...values) : null;
  const average =
    values.length > 0
      ? values.reduce((sum, value) => sum + value, 0) / values.length
      : null;
  const failures =
    series.unit === "check" ? values.filter((v) => v > 0).length : 0;
  const label = `${SERIES_LABELS[series.kind]}${series.detail ? ` (${series.detail})` : ""}`;
  return (
    <li className="space-y-3 rounded-xl border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-medium">{label}</h3>
        <p
          className={cn(
            "text-lg font-semibold tabular-nums",
            series.unit === "check" &&
              last &&
              (last.value > 0 ? "text-destructive" : "text-success"),
          )}
        >
          {last ? formatValue(series, last.value) : "Sin datos"}
        </p>
      </div>
      {series.points.length > 1 && series.unit !== "check" && (
        <Sparkline points={series.points} />
      )}
      {last ? (
        <p className="text-sm text-muted-foreground">
          {series.unit === "check"
            ? failures === 0
              ? `Sin fallas en ${series.points.length} lecturas.`
              : `Falló en ${failures} de ${series.points.length} lecturas.`
            : `Promedio ${formatValue(series, average ?? 0)} · máximo ${formatValue(series, max ?? 0)} · última lectura ${formatDateTime(last.at)}`}
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">
          CloudWatch no tiene lecturas de esta métrica en la ventana elegida.
        </p>
      )}
    </li>
  );
}
function ServerSection({ view }: { view: MonitoringView }) {
  if (view.state === "forbidden") return null;
  if (view.state === "off") {
    return (
      <section aria-labelledby="servidor" className="rounded-xl border bg-card">
        <h2 id="servidor" className="border-b p-4 font-medium sm:px-5">
          Monitoreo no configurado
        </h2>
        <div className="space-y-3 p-4 sm:px-5">
          <p className="text-muted-foreground">
            La aplicación no consulta AWS. Para ver CPU, red, memoria y disco
            del servidor hace falta:
          </p>
          <ul className="list-disc space-y-1 pl-5">
            {view.requirements.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      </section>
    );
  }
  if (view.state === "invalid") {
    return (
      <section aria-labelledby="servidor" className="rounded-xl border bg-card">
        <h2 id="servidor" className="border-b p-4 font-medium sm:px-5">
          El monitoreo está mal configurado
        </h2>
        <p className="p-4 sm:px-5">{view.problem}</p>
      </section>
    );
  }
  if (view.state === "error") {
    return (
      <section aria-labelledby="servidor" className="rounded-xl border bg-card">
        <h2 id="servidor" className="border-b p-4 font-medium sm:px-5">
          No se pudieron leer las métricas del servidor
        </h2>
        <div className="space-y-1 p-4 sm:px-5">
          <p>{view.reason}</p>
          <p className="text-sm text-muted-foreground">
            Código: {view.code || "sin código"} · {formatDateTime(view.at)}
          </p>
        </div>
      </section>
    );
  }
  return (
    <section aria-labelledby="servidor" className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="servidor" className="text-lg font-medium">
          Servidor {view.instanceId}
        </h2>
        <p className="text-sm text-muted-foreground">
          {view.region} · del {formatDateTime(view.from)} al{" "}
          {formatDateTime(view.to)} · cada {view.periodSeconds / 60} min
        </p>
      </div>
      <nav aria-label="Ventana" className="flex flex-wrap gap-2">
        {(Object.keys(MONITORING_WINDOWS) as MonitoringWindow[]).map((key) => (
          <Link
            key={key}
            href={
              key === "3"
                ? "/interno/monitoreo"
                : `/interno/monitoreo?horas=${key}`
            }
            aria-current={view.window === key ? "page" : undefined}
            className={cn(
              "inline-flex min-h-11 items-center rounded-lg border px-3 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
              view.window === key
                ? "bg-muted text-foreground"
                : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
            )}
          >
            {WINDOW_LABELS[key]}
          </Link>
        ))}
      </nav>
      <ul className="grid gap-4 md:grid-cols-2">
        {view.series.map((series) => (
          <SeriesCard key={series.kind} series={series} />
        ))}
      </ul>
      {!view.agent && (
        <p className="text-sm text-muted-foreground">
          Memoria y disco aparecen cuando se instala CloudWatch Agent en la
          instancia (ver docs/MONITOREO.md).
        </p>
      )}
      <p className="text-sm text-muted-foreground">
        Consultado el {formatDateTime(view.at)}; se vuelve a consultar a AWS
        cuando pasa un minuto.
      </p>
    </section>
  );
}
export default async function MonitoreoPage({
  searchParams,
}: PageProps<"/interno/monitoreo">) {
  const staff = await requireStaff("console.health.read");
  const params = await searchParams;
  const window: MonitoringWindow = isMonitoringWindow(params.horas)
    ? params.horas
    : "3";
  const [health, view] = await Promise.all([
    checkHealth(),
    getServerMonitoring(staff.userId, window),
  ]);
  return (
    <PageContainer>
      <title>Monitoreo · Consola interna</title>
      <PageHeader title="Monitoreo" />
      <HealthCard health={health} at={new Date()} showMonitoringLink={false} />
      <ServerSection view={view} />
    </PageContainer>
  );
}
