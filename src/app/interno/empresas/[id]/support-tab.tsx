import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import type { StaffContext } from "@/platform/staff";
import type { CompanySupportView, ContractView } from "@/platform/support";

import { ProvisionalBadge, businessMinutesText } from "../../soporte/sla-ui";
import { saveContractAction } from "./actions";
import { ContractForm } from "./contract-form";

function formatDay(value: string): string {
  return new Intl.DateTimeFormat("es-MX", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(`${value}T12:00:00Z`));
}

function spanText(contract: ContractView): string {
  return contract.endsOn
    ? `Del ${formatDay(contract.startsOn)} al ${formatDay(contract.endsOn)}`
    : `Desde el ${formatDay(contract.startsOn)}, sin fecha de término`;
}

export function SupportTab({
  staff,
  companyId,
  support,
}: {
  staff: StaffContext;
  companyId: string;
  support: CompanySupportView;
}) {
  const manages = staff.can("console.sla.manage");
  const templates = support.templates.map((template) => ({
    id: template.id,
    label: `${template.name}${template.contractual ? "" : " (provisional)"}`,
  }));
  return (
    <div className="max-w-3xl space-y-6">
      <section
        aria-labelledby="contrato-vigente"
        className="space-y-3 rounded-xl border bg-card p-4 sm:p-5"
      >
        <h2 id="contrato-vigente" className="font-medium">
          Contrato vigente
        </h2>
        {support.current ? (
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-muted-foreground">Plantilla</dt>
              <dd className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/interno/soporte/sla/${support.current.templateId}`}
                  className="inline-flex min-h-11 items-center font-medium underline underline-offset-4 sm:min-h-0"
                >
                  {support.current.templateName}
                </Link>
                {!support.current.contractual && <ProvisionalBadge />}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Vigencia</dt>
              <dd>{spanText(support.current)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Horas incluidas al mes</dt>
              <dd>
                {support.current.includedHours === null
                  ? "Sin horas incluidas"
                  : `${support.current.includedHours} h`}
              </dd>
            </div>
            {support.current.notes && (
              <div>
                <dt className="text-muted-foreground">Notas</dt>
                <dd className="[overflow-wrap:anywhere]">
                  {support.current.notes}
                </dd>
              </div>
            )}
          </dl>
        ) : (
          <p className="text-sm text-muted-foreground">
            {support.templateWhenNone
              ? `Sin contrato vigente: sus tickets se miden con la plantilla por omisión, «${support.templateWhenNone.name}».`
              : "Sin contrato vigente ni plantilla por omisión: sus tickets no se miden."}
          </p>
        )}
        <p className="text-sm text-muted-foreground">
          La empresa no ve su SLA ni su contrato.
        </p>
      </section>

      <section
        aria-labelledby="horas"
        className="space-y-3 rounded-xl border bg-card p-4 sm:p-5"
      >
        <h2 id="horas" className="font-medium">
          Horas registradas en sus tickets
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2">
          {support.months.map((month) => {
            const over =
              month.includedHours !== null &&
              month.minutes > month.includedHours * 60;
            return (
              <li key={month.label} className="rounded-lg border p-3 text-sm">
                <span className="block text-muted-foreground first-letter:uppercase">
                  {month.label}
                </span>
                <span className="block text-lg font-semibold tabular-nums">
                  {businessMinutesText(month.minutes)}
                </span>
                <span
                  className={`block ${over ? "text-destructive" : "text-muted-foreground"}`}
                >
                  {month.includedHours === null
                    ? "Sin horas incluidas en el contrato"
                    : over
                      ? `Pasa de las ${month.includedHours} h incluidas`
                      : `De ${month.includedHours} h incluidas`}
                </span>
              </li>
            );
          })}
        </ul>
        <p className="text-sm text-muted-foreground">
          Meses del calendario de la empresa ({support.timeZone}).
        </p>
      </section>

      {support.contracts.length > 0 && (
        <section
          aria-labelledby="contratos"
          className="rounded-xl border bg-card"
        >
          <h2 id="contratos" className="border-b p-4 font-medium sm:px-5">
            Contratos
          </h2>
          <ul className="divide-y">
            {support.contracts.map((contract) => (
              <li key={contract.id} className="space-y-2 p-4 text-sm sm:px-5">
                <p className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{contract.templateName}</span>
                  {contract.current && (
                    <Badge variant="secondary">Vigente</Badge>
                  )}
                </p>
                <p className="text-muted-foreground">
                  {spanText(contract)} ·{" "}
                  {contract.includedHours === null
                    ? "sin horas incluidas"
                    : `${contract.includedHours} h al mes`}{" "}
                  · Lo registró {contract.createdByName}
                </p>
                {contract.notes && (
                  <p className="[overflow-wrap:anywhere]">{contract.notes}</p>
                )}
                {manages && (
                  <details>
                    <summary className="inline-flex min-h-11 cursor-pointer items-center rounded-lg font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50">
                      Corregir o terminar
                    </summary>
                    <div className="mt-3">
                      <ContractForm
                        idPrefix={`contrato-${contract.id}`}
                        action={saveContractAction.bind(
                          null,
                          companyId,
                          contract.id,
                        )}
                        initial={{
                          templateId: contract.templateId,
                          startsOn: contract.startsOn,
                          endsOn: contract.endsOn ?? "",
                          includedHours:
                            contract.includedHours === null
                              ? ""
                              : String(contract.includedHours),
                          notes: contract.notes,
                        }}
                        templates={templates}
                        submitLabel="Guardar contrato"
                      />
                    </div>
                  </details>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {manages && (
        <section
          aria-labelledby="nuevo-contrato"
          className="space-y-3 rounded-xl border bg-card p-4 sm:p-5"
        >
          <h2 id="nuevo-contrato" className="font-medium">
            Registrar contrato
          </h2>
          <p className="text-sm text-muted-foreground">
            Dos contratos de la empresa no pueden encimarse en fechas.
          </p>
          <ContractForm
            idPrefix="contrato-nuevo"
            action={saveContractAction.bind(null, companyId, null)}
            initial={{
              templateId: "",
              startsOn: "",
              endsOn: "",
              includedHours: "",
              notes: "",
            }}
            templates={templates}
            submitLabel="Registrar contrato"
          />
        </section>
      )}
    </div>
  );
}
