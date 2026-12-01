import { LifeBuoy } from "lucide-react";
import Link from "next/link";
import { PageContainer, PageHeader } from "@/components/states";
import { formatDateTime } from "@/lib";
import { listOpenSupportAccess } from "@/platform/authorization";
import {
  COMPANY_STATE_LABELS,
  getConsoleOverview,
  type CompanyState,
} from "@/platform/billing";
import { checkHealth } from "@/platform/ops";
import { requireStaff } from "@/platform/staff";
import {
  STAFF_ALERT_REASON_LABELS,
  SUPPORT_TICKET_PRIORITIES,
  SUPPORT_TICKET_PRIORITY_SHORT,
  countOpenTicketsByPriority,
  countSlaAlerts,
  listStaffTicketAlerts,
} from "@/platform/support";
import { EnterSupport } from "./enter-support";
import { HealthCard } from "./health-card";
const INDICATORS: CompanyState[] = [
  "vigente",
  "por_vencer",
  "vencida",
  "sin_plan",
  "demostracion",
  "soporte",
];
export default async function InternoPage() {
  const staff = await requireStaff("console.dashboard.read");
  const seesCompanies = staff.can("console.company.read");
  const seesHealth = staff.can("console.health.read");
  const entersSupport = staff.can("console.support.enter");
  const seesTickets = staff.can("console.ticket.read");
  const seesSla = seesTickets && staff.can("console.sla.read");
  const [overview, health, support, tickets, sla, alerts] = await Promise.all([
    seesCompanies ? getConsoleOverview(staff.userId) : null,
    seesHealth ? checkHealth() : null,
    entersSupport ? listOpenSupportAccess(staff.userId) : [],
    seesTickets ? countOpenTicketsByPriority(staff.userId) : null,
    seesSla ? countSlaAlerts(staff.userId) : null,
    seesTickets ? listStaffTicketAlerts(staff.userId) : null,
  ]);
  const healthAt = new Date();
  return (
    <PageContainer>
      <title>Inicio · Consola interna</title>
      <PageHeader title="Inicio" />

      {entersSupport && support.length > 0 && (
        <section
          aria-labelledby="soporte-abierto"
          className="rounded-xl border bg-card"
        >
          <h2
            id="soporte-abierto"
            className="flex items-center gap-2 border-b p-4 font-medium sm:px-5"
          >
            <LifeBuoy aria-hidden="true" className="size-4" />
            Piden soporte
          </h2>
          <ul className="divide-y">
            {support.map((row) => (
              <li
                key={row.organizationId}
                className="flex flex-wrap items-center justify-between gap-3 p-4 sm:px-5"
              >
                <span className="min-w-0">
                  <span className="block font-medium [overflow-wrap:anywhere]">
                    {row.name}
                  </span>
                  <span className="block text-sm text-muted-foreground">
                    Acceso abierto hasta el {formatDateTime(row.until)}
                  </span>
                </span>
                <EnterSupport
                  organizationId={row.organizationId}
                  name={row.name}
                />
              </li>
            ))}
          </ul>
        </section>
      )}

      {alerts && (
        <section
          aria-labelledby="por-atender"
          className="rounded-xl border bg-card"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b p-4 sm:px-5">
            <h2 id="por-atender" className="font-medium">
              Por atender
            </h2>
            <Link
              href="/interno/soporte/avisos"
              className="inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4 sm:min-h-0"
            >
              Avisos por correo
            </Link>
          </div>
          {alerts.rows.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground sm:px-5">
              Nada espera al personal en tus tickets ni en los que no tienen
              responsable.
            </p>
          ) : (
            <ul className="divide-y">
              {alerts.rows.map((row) => (
                <li key={row.ticketId} className="relative">
                  <Link
                    href={`/interno/soporte/${row.ticketId}`}
                    className="flex flex-col gap-1 p-4 outline-none after:absolute after:inset-0 hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 sm:px-5"
                  >
                    <span className="font-medium [overflow-wrap:anywhere]">
                      {row.numberText} · {row.subject}
                    </span>
                    <span className="text-sm [overflow-wrap:anywhere] text-muted-foreground">
                      {STAFF_ALERT_REASON_LABELS[row.reason]} ·{" "}
                      {SUPPORT_TICKET_PRIORITY_SHORT[row.priority]} ·{" "}
                      {row.companyName}
                      {row.assignedToViewer ? " · Asignado a ti" : ""}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {(alerts.total > alerts.rows.length || alerts.truncated) && (
            <p className="border-t p-4 text-sm text-muted-foreground sm:px-5">
              {alerts.total > alerts.rows.length
                ? `Se muestran ${alerts.rows.length} de ${alerts.total.toLocaleString("es-MX")}. `
                : ""}
              {alerts.truncated
                ? "Se revisaron los primeros 2,000 tickets sin cerrar."
                : ""}
            </p>
          )}
        </section>
      )}

      {tickets && (
        <section aria-labelledby="tickets" className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="tickets" className="text-lg font-medium">
              Tickets sin cerrar
            </h2>
            <p className="text-sm text-muted-foreground">
              <Link
                href="/interno/soporte"
                className="inline-flex min-h-11 items-center font-medium text-foreground underline underline-offset-4 sm:min-h-0"
              >
                Ver todos
              </Link>
            </p>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {SUPPORT_TICKET_PRIORITIES.map((priority) => (
              <li key={priority}>
                <Link
                  href={`/interno/soporte?prioridad=${priority}`}
                  className="flex min-h-24 flex-col justify-between rounded-xl border bg-card p-4 outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 sm:p-5"
                >
                  <span className="text-sm text-muted-foreground">
                    {SUPPORT_TICKET_PRIORITY_SHORT[priority]}
                  </span>
                  <span className="text-3xl font-semibold tabular-nums">
                    {tickets[priority].toLocaleString("es-MX")}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {sla && (
            <ul className="grid gap-3 sm:grid-cols-2">
              <li>
                <Link
                  href="/interno/soporte?sla=vencidos"
                  className="flex min-h-24 flex-col justify-between rounded-xl border bg-card p-4 outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 sm:p-5"
                >
                  <span className="text-sm text-muted-foreground">
                    SLA vencido
                  </span>
                  <span
                    className={`text-3xl font-semibold tabular-nums ${sla.breached > 0 ? "text-destructive" : ""}`}
                  >
                    {sla.breached.toLocaleString("es-MX")}
                  </span>
                </Link>
              </li>
              <li>
                <div className="flex min-h-24 flex-col justify-between rounded-xl border bg-card p-4 sm:p-5">
                  <span className="text-sm text-muted-foreground">
                    SLA por vencer
                  </span>
                  <span className="text-3xl font-semibold tabular-nums">
                    {sla.atRisk.toLocaleString("es-MX")}
                  </span>
                </div>
              </li>
            </ul>
          )}
          {sla?.truncated && (
            <p className="text-sm text-muted-foreground">
              El SLA se revisó en los primeros 2,000 tickets sin cerrar.
            </p>
          )}
        </section>
      )}

      {overview && (
        <section aria-labelledby="empresas" className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="empresas" className="text-lg font-medium">
              Empresas
            </h2>
            <p className="text-sm text-muted-foreground">
              Contado el {formatDateTime(overview.countedAt)} ·{" "}
              <Link
                href="/interno/empresas"
                className="inline-flex min-h-11 items-center font-medium text-foreground underline underline-offset-4 sm:min-h-0"
              >
                {overview.total.toLocaleString("es-MX")} en total
              </Link>
            </p>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {INDICATORS.map((state) => (
              <li key={state}>
                <Link
                  href={`/interno/empresas?estado=${state}`}
                  className="flex min-h-24 flex-col justify-between rounded-xl border bg-card p-4 outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 sm:p-5"
                >
                  <span className="text-sm text-muted-foreground">
                    {COMPANY_STATE_LABELS[state]}
                  </span>
                  <span className="text-3xl font-semibold tabular-nums">
                    {overview[state].toLocaleString("es-MX")}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="text-sm text-muted-foreground">
            Por vencer: el plan termina en los próximos 15 días. Todas las
            empresas comparten una sola instalación.
          </p>
        </section>
      )}

      {health && (
        <HealthCard health={health} at={healthAt} showMonitoringLink />
      )}
    </PageContainer>
  );
}
