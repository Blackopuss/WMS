import { ChevronLeft } from "lucide-react";
import Link from "next/link";

import { PageContainer, PageHeader } from "@/components/states";
import { requireStaff } from "@/platform/staff";

import { saveTemplateAction } from "../actions";
import { EMPTY_TEMPLATE, holidayHintFor } from "../template-defaults";
import { TemplateForm } from "../template-form";

export default async function NuevaPlantillaSlaPage() {
  await requireStaff("console.sla.manage");
  return (
    <PageContainer>
      <title>Nueva plantilla de SLA · Consola interna</title>
      <Link
        href="/interno/soporte/sla"
        className="inline-flex min-h-11 items-center gap-1 rounded-lg text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <ChevronLeft aria-hidden="true" className="size-4" />
        Plantillas de SLA
      </Link>
      <PageHeader title="Nueva plantilla de SLA" />
      <TemplateForm
        action={saveTemplateAction.bind(null, null)}
        initial={EMPTY_TEMPLATE}
        holidayHint={holidayHintFor(new Date())}
        submitLabel="Crear plantilla"
      />
    </PageContainer>
  );
}
