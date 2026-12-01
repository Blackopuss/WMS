import { formatDate, formatStorageSize } from "@/lib";
import type { CompanyPlan, CompanyUsage } from "@/platform/billing";

const JOB_STATUS: Record<string, string> = {
  PENDING: "En espera",
  RUNNING: "En curso",
  DONE: "Terminados",
  FAILED: "Fallidos",
};

export function UsageTab({
  company,
  usage,
}: {
  company: CompanyPlan;
  usage: CompanyUsage;
}) {
  const quotas: [string, string][] = [
    [
      "Productos activos",
      company.productLimit === null
        ? `${company.productsUsed}, sin cupo`
        : `${company.productsUsed} de ${company.productLimit}`,
    ],
    [
      "Personas activas",
      company.users === null
        ? `${company.activeMembers}, sin cupo`
        : `${company.activeMembers} de ${company.users}`,
    ],
    [
      "Almacenamiento",
      `${formatStorageSize(company.storageUsedKib)} de ${company.storageGb.toLocaleString("es-MX")} GB`,
    ],
    ["Archivos guardados", usage.storedFiles.toLocaleString("es-MX")],
  ];
  const recent: [string, number][] = [
    ["Movimientos de inventario", usage.movements],
    ["Pedidos de salida", usage.outboundOrders],
    ["Órdenes de compra", usage.purchaseOrders],
    ["Órdenes de producción", usage.productionOrders],
    ["Ejecuciones de automatizaciones", usage.automationRuns],
  ];
  return (
    <>
      <section
        aria-labelledby="consumo-cupos"
        className="rounded-xl border bg-card p-4 sm:p-5"
      >
        <h2 id="consumo-cupos" className="font-medium">
          Cupos del plan
        </h2>
        <dl className="mt-3 grid gap-3 sm:grid-cols-2">
          {quotas.map(([term, value]) => (
            <div key={term}>
              <dt className="text-sm text-muted-foreground">{term}</dt>
              <dd className="font-medium">{value}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section
        aria-labelledby="consumo-reciente"
        className="rounded-xl border bg-card p-4 sm:p-5"
      >
        <h2 id="consumo-reciente" className="font-medium">
          Últimos 30 días
        </h2>
        <p className="text-sm text-muted-foreground">
          Desde el {formatDate(usage.since)}.
        </p>
        <dl className="mt-3 grid gap-3 sm:grid-cols-2">
          {recent.map(([term, value]) => (
            <div key={term}>
              <dt className="text-sm text-muted-foreground">{term}</dt>
              <dd className="font-medium">{value.toLocaleString("es-MX")}</dd>
            </div>
          ))}
          <div>
            <dt className="text-sm text-muted-foreground">
              Trabajos en segundo plano
            </dt>
            <dd className="font-medium">
              {usage.jobs.length === 0
                ? "Ninguno"
                : usage.jobs
                    .map(
                      (job) =>
                        `${JOB_STATUS[job.status] ?? job.status}: ${job.count.toLocaleString("es-MX")}`,
                    )
                    .join(" · ")}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">Llamadas a la API</dt>
            <dd className="font-medium">No se miden con historial</dd>
          </div>
        </dl>
      </section>
    </>
  );
}
