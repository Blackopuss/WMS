import {
  ChevronLeft,
  ChevronRight,
  MapPin,
  Search,
  Wrench,
} from "lucide-react";
import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";

import { CameraScanButton } from "@/components/camera-scan";
import {
  EmptyState,
  NoAccessState,
  NoModuleState,
  PageContainer,
  PageHeader,
} from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  listProductionAreas,
  listProductionPeople,
  listReworkSources,
} from "@/modules/production";
import { getModuleAccess } from "@/platform/billing";
import { getUnit } from "@/platform/catalog";

import { ReworkOrderForm } from "../rework-form";

export const metadata: Metadata = { title: "Nueva orden de reproceso" };

const backClass =
  "inline-flex min-h-11 items-center gap-1 rounded-lg text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50";

const rowLink =
  "flex min-h-16 items-center gap-3 p-4 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset sm:px-5";

export default async function NuevaOrdenReprocesoPage({
  searchParams,
}: PageProps<"/produccion/reproceso/nuevo">) {
  const access = await getModuleAccess();
  const back = (
    <Link href="/produccion" className={backClass}>
      <ChevronLeft aria-hidden="true" className="size-4" />
      Producción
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
  const { q, origen, pagina } = await searchParams;
  const search = typeof q === "string" ? q.slice(0, 100) : undefined;
  const key = typeof origen === "string" ? origen.slice(0, 160) : "";
  const chosen = key
    ? ((await listReworkSources(actor, { key })).items[0] ?? null)
    : null;

  if (key && chosen) {
    const [areas, people] = await Promise.all([
      listProductionAreas(actor),
      listProductionPeople(actor),
    ]);
    return (
      <PageContainer>
        <Link href="/produccion/reproceso/nuevo" className={backClass}>
          <ChevronLeft aria-hidden="true" className="size-4" />
          Elegir otra cosa
        </Link>
        <PageHeader title={`Restaurar ${chosen.productName}`} />
        <p className="-mt-2 text-sm [overflow-wrap:anywhere] text-muted-foreground">
          {chosen.sku} · {chosen.statusLabel} en {chosen.placeText}
          {chosen.lotCode ? ` · lote ${chosen.lotCode}` : ""} · sin retener{" "}
          {chosen.freeText}
        </p>
        {areas.length === 0 ? (
          <EmptyState
            icon={MapPin}
            title="No hay áreas de producción"
            description="Una orden se hace en una ubicación de uso «Producción» de este almacén. Cambia el uso de una ubicación en Ubicaciones."
          />
        ) : (
          <ReworkOrderForm
            unitName={getUnit(chosen.unitCode).plural}
            bySerial={chosen.bySerial}
            areas={areas}
            people={people}
            initial={{
              source: chosen.key,
              quantity: "",
              serials: "",
              parts: "",
              areaLocationId: areas.length === 1 ? areas[0]!.id : "",
              dueOn: "",
              priority: "NORMAL",
              note: "",
              assigneeIds: [],
            }}
            submitLabel="Crear orden de reproceso"
          />
        )}
      </PageContainer>
    );
  }

  const list = await listReworkSources(actor, {
    q: search,
    page:
      typeof pagina === "string" && /^\d{1,6}$/.test(pagina)
        ? Number(pagina)
        : undefined,
  });
  const here = (page: number) => {
    const params = new URLSearchParams();
    if (search) params.set("q", search);
    if (page > 1) params.set("pagina", String(page));
    const query = params.toString();
    return query
      ? `/produccion/reproceso/nuevo?${query}`
      : "/produccion/reproceso/nuevo";
  };

  return (
    <PageContainer>
      {back}
      <PageHeader title="Nueva orden de reproceso" />
      <Form
        action="/produccion/reproceso/nuevo"
        role="search"
        className="flex max-w-3xl flex-wrap items-center gap-2"
      >
        <label htmlFor="q" className="sr-only">
          Buscar lo que se va a restaurar
        </label>
        <Input
          className="min-w-48 flex-[2_1_12rem]"
          id="q"
          name="q"
          type="search"
          defaultValue={search}
          key={search}
          placeholder="Nombre, clave o código de barras"
          maxLength={100}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint="search"
        />
        <CameraScanButton target="q" title="Buscar producto con la cámara" />
        <Button type="submit" variant="outline">
          <Search aria-hidden="true" data-icon="inline-start" />
          Buscar
        </Button>
      </Form>
      {list.total === 0 ? (
        <EmptyState
          icon={Wrench}
          title={
            search
              ? "Nada por restaurar coincide"
              : "No hay nada en restauración, dañado ni rechazado"
          }
          description="Una orden de reproceso restaura lo que está en restauración, dañado o rechazado en este almacén."
        />
      ) : (
        <section
          aria-label="Lo que se puede restaurar"
          className="max-w-3xl rounded-xl border bg-card"
        >
          <ul className="divide-y">
            {list.items.map((item) => (
              <li key={item.key}>
                <Link
                  href={`/produccion/reproceso/nuevo?origen=${encodeURIComponent(item.key)}`}
                  className={rowLink}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium [overflow-wrap:anywhere]">
                      {item.productName}
                    </span>
                    <span className="block text-sm [overflow-wrap:anywhere] text-muted-foreground">
                      {item.sku} · {item.statusLabel} en {item.placeText}
                      {item.lotCode ? ` · lote ${item.lotCode}` : ""} · sin
                      retener {item.freeText}
                    </span>
                  </span>
                  <ChevronRight
                    aria-hidden="true"
                    className="size-4 shrink-0 text-muted-foreground"
                  />
                </Link>
              </li>
            ))}
          </ul>
          {list.pageCount > 1 && (
            <nav
              aria-label="Páginas"
              className="flex items-center justify-between gap-3 border-t p-4 sm:px-5"
            >
              {list.page > 1 ? (
                <Button asChild variant="outline">
                  <Link href={here(list.page - 1)} rel="prev">
                    <ChevronLeft aria-hidden="true" data-icon="inline-start" />
                    Anterior
                  </Link>
                </Button>
              ) : (
                <span aria-hidden="true" />
              )}
              <p className="text-sm text-muted-foreground tabular-nums">
                Página {list.page} de {list.pageCount}
              </p>
              {list.page < list.pageCount ? (
                <Button asChild variant="outline">
                  <Link href={here(list.page + 1)} rel="next">
                    Siguiente
                    <ChevronRight aria-hidden="true" data-icon="inline-end" />
                  </Link>
                </Button>
              ) : (
                <span aria-hidden="true" />
              )}
            </nav>
          )}
        </section>
      )}
    </PageContainer>
  );
}
