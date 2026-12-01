import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageContainer, PageHeader } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { formatDateTime } from "@/lib";
import { requireStaff } from "@/platform/staff";
import {
  SUPPORT_TICKET_PRIORITIES,
  SUPPORT_TICKET_PRIORITY_SHORT,
  getSlaTemplate,
} from "@/platform/support";

import { ProvisionalBadge, businessMinutesText } from "../../sla-ui";
import { saveTemplateAction } from "../actions";
import { holidayHintFor, valuesOfTemplate } from "../template-defaults";
import { TemplateForm } from "../template-form";

export default async function PlantillaSlaPage({
  params,
}: PageProps<"/interno/soporte/sla/[id]">) {
  const staff = await requireStaff("console.sla.read");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const template = await getSlaTemplate(staff.userId, id);
  if (!template) notFound();
  const manages = staff.can("console.sla.manage");

  return (
    <PageContainer>
      <title>{`${template.name} · Consola interna`}</title>
      <Link
        href="/interno/soporte/sla"
        className="inline-flex min-h-11 items-center gap-1 rounded-lg text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <ChevronLeft aria-hidden="true" className="size-4" />
        Plantillas de SLA
      </Link>
      <PageHeader title={template.name} />
      <div className="flex flex-wrap items-center gap-2">
        {template.isDefault && <Badge variant="secondary">Por omisión</Badge>}
        {template.contractual ? (
          <Badge variant="outline">Contractual</Badge>
        ) : (
          <ProvisionalBadge />
        )}
        <span className="text-sm text-muted-foreground">
          Cambió el {formatDateTime(template.updatedAt)} ·{" "}
          {template.contracts === 1
            ? "1 contrato la usa"
            : `${template.contracts.toLocaleString("es-MX")} contratos la usan`}
        </span>
      </div>
      <section
        aria-labelledby="tiempos"
        className="max-w-3xl rounded-xl border bg-card"
      >
        <h2 id="tiempos" className="border-b p-4 font-medium sm:px-5">
          Tiempos (horario hábil)
        </h2>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-muted-foreground">
              <th scope="col" className="p-3 font-normal sm:px-5">
                Prioridad
              </th>
              <th scope="col" className="p-3 font-normal">
                Primera respuesta
              </th>
              <th scope="col" className="p-3 font-normal sm:pr-5">
                Resolución
              </th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {SUPPORT_TICKET_PRIORITIES.map((priority) => (
              <tr key={priority}>
                <th scope="row" className="p-3 text-left font-medium sm:px-5">
                  {SUPPORT_TICKET_PRIORITY_SHORT[priority]}
                </th>
                <td className="p-3">
                  {businessMinutesText(
                    template.targets[priority].firstResponseMinutes,
                  )}
                </td>
                <td className="p-3 sm:pr-5">
                  {businessMinutesText(
                    template.targets[priority].resolutionMinutes,
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="border-t p-4 text-sm text-muted-foreground sm:px-5">
          {template.workDaysText} · {template.startTime} a {template.endTime} ·{" "}
          {template.timeZone} ·{" "}
          {template.holidays.length === 0
            ? "Sin días festivos"
            : `Festivos: ${template.holidays.join(", ")}`}
        </p>
      </section>
      {manages && (
        <section aria-labelledby="editar" className="space-y-3">
          <h2 id="editar" className="text-lg font-medium">
            Editar plantilla
          </h2>
          <p className="max-w-3xl text-sm text-muted-foreground">
            Cambiar los tiempos o el calendario vuelve a calcular el SLA de
            todos los tickets que mide esta plantilla, también los anteriores.
          </p>
          <TemplateForm
            action={saveTemplateAction.bind(null, template.id)}
            initial={valuesOfTemplate(template)}
            holidayHint={holidayHintFor(new Date())}
            submitLabel="Guardar cambios"
          />
        </section>
      )}
    </PageContainer>
  );
}
