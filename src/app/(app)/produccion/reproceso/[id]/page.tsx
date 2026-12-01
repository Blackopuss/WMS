import { ChevronLeft, Wrench } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import {
  EmptyState,
  NoAccessState,
  NoModuleState,
  PageContainer,
  PageHeader,
} from "@/components/states";
import {
  getReworkDraft,
  listProductionAreas,
  listProductionPeople,
} from "@/modules/production";
import { getModuleAccess } from "@/platform/billing";
import { getUnit } from "@/platform/catalog";

import { ReworkOrderForm } from "../rework-form";

export const metadata: Metadata = { title: "Cambiar orden de reproceso" };

const backClass =
  "inline-flex min-h-11 items-center gap-1 rounded-lg text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50";

const idPath = (value: string) =>
  String(value)
    .replace(/[^0-9a-f-]/gi, "")
    .slice(0, 36);

export default async function CambiarReprocesoPage({
  params,
}: PageProps<"/produccion/reproceso/[id]">) {
  const access = await getModuleAccess();
  const { id } = await params;
  const back = (
    <Link href={`/produccion/${idPath(id)}`} className={backClass}>
      <ChevronLeft aria-hidden="true" className="size-4" />
      La orden
    </Link>
  );
  if (!access.can("production.order.create")) {
    return (
      <PageContainer>
        {back}
        <NoAccessState />
      </PageContainer>
    );
  }
  if (access.moduleState("production") !== "active") {
    return (
      <PageContainer>
        {back}
        <NoModuleState module="Producción" />
      </PageContainer>
    );
  }
  const actor = {
    organizationId: access.organization.id,
    userId: access.user.id,
  };
  const draft = await getReworkDraft(actor, id);
  if (!draft) {
    return (
      <PageContainer>
        {back}
        <EmptyState
          icon={Wrench}
          title="Esta orden ya no se cambia"
          description="Solo un borrador de reproceso se cambia."
        />
      </PageContainer>
    );
  }
  const [areas, people] = await Promise.all([
    listProductionAreas(actor),
    listProductionPeople(actor),
  ]);
  return (
    <PageContainer>
      {back}
      <PageHeader title={`Cambiar ${draft.numberText}`} />
      {draft.source ? (
        <p className="-mt-2 text-sm [overflow-wrap:anywhere] text-muted-foreground">
          {draft.source.productName} · {draft.source.statusLabel} en{" "}
          {draft.source.placeText}
          {draft.source.lotCode ? ` · lote ${draft.source.lotCode}` : ""} · sin
          retener {draft.source.freeText}
        </p>
      ) : (
        <p className="-mt-2 text-sm text-destructive">
          Lo que esta orden restauraba ya no está donde se eligió: cancélala y
          crea otra.
        </p>
      )}
      {draft.source && (
        <ReworkOrderForm
          orderId={draft.orderId}
          unitName={getUnit(draft.source.unitCode).plural}
          bySerial={draft.source.bySerial}
          areas={areas}
          people={people}
          initial={draft.values}
          submitLabel="Guardar"
        />
      )}
    </PageContainer>
  );
}
