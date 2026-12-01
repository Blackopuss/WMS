import { formatDate, formatDateTime, formatStorageSize } from "@/lib";
import { moduleRegistry } from "@/modules/registry";
import { describeAuditAction } from "@/platform/audit";
import {
  renewalDaysLeft,
  type CompanyPlan,
  type CompanySummaryExtras,
} from "@/platform/billing";
import type { StaffContext } from "@/platform/staff";

import { EnterSupport } from "../../enter-support";

export function commercialState(company: CompanyPlan): string {
  if (company.isDemo) return "Demostración";
  if (company.endedAt) return "Vencida (solo lectura)";
  if (company.productLimit === null && company.modules.length === 0) {
    return "Sin plan";
  }
  if (renewalDaysLeft(company.validUntil) !== null) return "Por vencer";
  return "Con plan vigente";
}

export function SummaryTab({
  staff,
  company,
  extras,
  supportUntil,
}: {
  staff: StaffContext;
  company: CompanyPlan;
  extras: CompanySummaryExtras | null;
  supportUntil: Date | null;
}) {
  const moduleNames = moduleRegistry.all
    .filter((module) => company.modules.includes(module.id))
    .map((module) => module.name);
  const facts: [string, string][] = [
    ["Estado", commercialState(company)],
    ["Identificador", company.id],
    ...(company.ownerEmail
      ? ([["Titular", `${company.ownerName} · ${company.ownerEmail}`]] as [
          string,
          string,
        ][])
      : []),
    [
      "Inicio del plan",
      extras?.planStart ? formatDate(extras.planStart) : "Sin plan",
    ],
    [
      "Fin del plan",
      company.endedAt
        ? `Venció el ${formatDate(company.endedAt)}`
        : company.validUntil
          ? formatDate(company.validUntil)
          : company.modules.length > 0
            ? "Sin fecha de término"
            : "Sin plan",
    ],
    ["Módulos activos", moduleNames.join(", ") || "Ninguno"],
    [
      "Productos",
      company.productLimit === null
        ? "Sin cupo asignado"
        : `${company.productsUsed} de ${company.productLimit}`,
    ],
    [
      "Personas activas",
      company.users === null
        ? `${company.activeMembers}, sin cupo asignado`
        : `${company.activeMembers} de ${company.users}`,
    ],
    [
      "Almacenes incluidos",
      company.facilities === null ? "1" : String(company.facilities),
    ],
    [
      "Archivos",
      `${formatStorageSize(company.storageUsedKib)} de ${company.storageGb.toLocaleString("es-MX")} GB`,
    ],
    [
      "Soporte",
      supportUntil
        ? `Abierto por el titular hasta el ${formatDateTime(supportUntil)}`
        : "Cerrado",
    ],
    [
      "Última actividad administrativa",
      extras?.lastActivity
        ? `${describeAuditAction(extras.lastActivity.action)} · ${formatDateTime(extras.lastActivity.at)}`
        : "Sin registros",
    ],
  ];
  return (
    <>
      <section
        aria-labelledby="resumen"
        className="rounded-xl border bg-card p-4 sm:p-5"
      >
        <h2 id="resumen" className="font-medium">
          Resumen
        </h2>
        <dl className="mt-3 grid gap-3 sm:grid-cols-2">
          {facts.map(([term, value]) => (
            <div key={term}>
              <dt className="text-sm text-muted-foreground">{term}</dt>
              <dd className="font-medium [overflow-wrap:anywhere]">{value}</dd>
            </div>
          ))}
        </dl>
      </section>
      {supportUntil && staff.can("console.support.enter") && (
        <section
          aria-labelledby="soporte"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4 sm:p-5"
        >
          <div>
            <h2 id="soporte" className="font-medium">
              Acceso de soporte abierto
            </h2>
            <p className="text-sm text-muted-foreground">
              Solo lectura, sin el equipo ni sus correos.
            </p>
          </div>
          <EnterSupport organizationId={company.id} name={company.name} />
        </section>
      )}
    </>
  );
}
