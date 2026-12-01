import { ChevronRight, Timer } from "lucide-react";
import Link from "next/link";

import { EmptyState, PageContainer, PageHeader } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { requireStaff } from "@/platform/staff";
import {
  SUPPORT_TICKET_PRIORITIES,
  SUPPORT_TICKET_PRIORITY_SHORT,
  listSlaTemplates,
} from "@/platform/support";

import { ProvisionalBadge, businessMinutesText } from "../sla-ui";

export default async function SlaPage() {
  const staff = await requireStaff("console.sla.read");
  const templates = (await listSlaTemplates(staff.userId)) ?? [];
  const manages = staff.can("console.sla.manage");

  return (
    <PageContainer>
      <title>SLA · Consola interna</title>
      <PageHeader
        title="Plantillas de SLA"
        actions={
          manages ? (
            <Button asChild>
              <Link href="/interno/soporte/sla/nueva">Nueva plantilla</Link>
            </Button>
          ) : undefined
        }
      />
      <p className="max-w-3xl text-sm text-muted-foreground">
        Los tiempos se cuentan en horario hábil. Un ticket se mide con la
        plantilla del contrato vigente de su empresa el día en que se abrió; sin
        contrato, con la plantilla por omisión. El contrato de cada empresa está
        en su ficha, pestaña «Soporte».
      </p>
      {templates.length === 0 ? (
        <EmptyState
          icon={Timer}
          title="Sin plantillas"
          description="Crea una plantilla para medir el SLA de los tickets."
        />
      ) : (
        <ul className="grid max-w-5xl gap-4 lg:grid-cols-2">
          {templates.map((template) => (
            <li key={template.id}>
              <Link
                href={`/interno/soporte/sla/${template.id}`}
                className="flex h-full flex-col gap-3 rounded-xl border bg-card p-4 outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 sm:p-5"
              >
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-medium [overflow-wrap:anywhere]">
                    {template.name}
                  </span>
                  {template.isDefault && (
                    <Badge variant="secondary">Por omisión</Badge>
                  )}
                  {!template.contractual && <ProvisionalBadge />}
                  <ChevronRight
                    aria-hidden="true"
                    className="ml-auto size-4 shrink-0 text-muted-foreground"
                  />
                </span>
                <span className="text-sm text-muted-foreground">
                  {template.workDaysText} · {template.startTime} a{" "}
                  {template.endTime} · {template.timeZone}
                  {template.holidays.length > 0 &&
                    ` · ${template.holidays.length} festivos`}
                </span>
                <span className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
                  {SUPPORT_TICKET_PRIORITIES.map((priority) => (
                    <span key={priority}>
                      <span className="block text-muted-foreground">
                        {SUPPORT_TICKET_PRIORITY_SHORT[priority]}
                      </span>
                      {businessMinutesText(
                        template.targets[priority].firstResponseMinutes,
                      )}{" "}
                      /{" "}
                      {businessMinutesText(
                        template.targets[priority].resolutionMinutes,
                      )}
                    </span>
                  ))}
                </span>
                <span className="text-sm text-muted-foreground">
                  Primera respuesta / resolución ·{" "}
                  {template.contracts === 1
                    ? "1 contrato"
                    : `${template.contracts.toLocaleString("es-MX")} contratos`}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </PageContainer>
  );
}
