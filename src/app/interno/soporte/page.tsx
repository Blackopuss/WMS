import { ChevronRight, LifeBuoy } from "lucide-react";
import Form from "next/form";
import Link from "next/link";

import { EmptyState, PageContainer, PageHeader } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDateTime } from "@/lib";
import { requireStaff } from "@/platform/staff";
import {
  STAFF_PRIORITY_FILTERS,
  STAFF_TICKET_FILTERS,
  isStaffTicketFilter,
  isSupportTicketPriority,
  listTicketsForStaff,
} from "@/platform/support";

import {
  TicketPriorityBadge,
  TicketStatusBadge,
} from "../../(app)/configuracion/soporte/ticket-ui";
import { FilterSelect } from "../../(app)/inventario/filter-select";
import { Pager } from "../pager";
import { SlaBadge } from "./sla-ui";

const SLA_FILTERS = [{ id: "vencidos", name: "Vencidos" }];

export default async function SoporteInternoPage({
  searchParams,
}: PageProps<"/interno/soporte">) {
  const staff = await requireStaff("console.ticket.read");
  const params = await searchParams;
  const filter = isStaffTicketFilter(params.estado) ? params.estado : "open";
  const priority = isSupportTicketPriority(params.prioridad)
    ? params.prioridad
    : null;
  const company =
    typeof params.empresa === "string" ? params.empresa.slice(0, 120) : "";
  const requested = Number(
    typeof params.pagina === "string" ? params.pagina : "1",
  );
  const seesSla = staff.can("console.sla.read");
  const onlyBreached = seesSla && params.sla === "vencidos";
  const list = await listTicketsForStaff(staff.userId, {
    filter,
    priority,
    company,
    page: Number.isFinite(requested) ? requested : 1,
    sla: onlyBreached ? "breached" : null,
  });
  const href = (page: number) => {
    const query = new URLSearchParams();
    if (filter !== "open") query.set("estado", filter);
    if (priority) query.set("prioridad", priority);
    if (company) query.set("empresa", company);
    if (onlyBreached) query.set("sla", "vencidos");
    if (page > 1) query.set("pagina", String(page));
    const text = query.toString();
    return `/interno/soporte${text ? `?${text}` : ""}`;
  };
  const filtered =
    filter !== "open" || priority !== null || company !== "" || onlyBreached;

  return (
    <PageContainer>
      <title>Soporte · Consola interna</title>
      <PageHeader title="Soporte" />
      {seesSla && (
        <p className="-mt-2 text-sm">
          <Link
            href="/interno/soporte/sla"
            className="inline-flex min-h-11 items-center font-medium underline underline-offset-4 sm:min-h-0"
          >
            Plantillas de SLA
          </Link>
        </p>
      )}
      <Form
        action="/interno/soporte"
        className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end"
      >
        <FilterSelect
          id="estado"
          name="estado"
          label="Estado"
          value={filter === "open" ? "" : filter}
          allLabel="Sin cerrar"
          options={STAFF_TICKET_FILTERS.filter((each) => each.id !== "open")}
          className="sm:max-w-60"
        />
        <FilterSelect
          id="prioridad"
          name="prioridad"
          label="Prioridad"
          value={priority ?? ""}
          allLabel="Todas las prioridades"
          options={STAFF_PRIORITY_FILTERS}
          className="sm:max-w-60"
        />
        {seesSla && (
          <FilterSelect
            id="sla"
            name="sla"
            label="SLA"
            value={onlyBreached ? "vencidos" : ""}
            allLabel="Todos"
            options={SLA_FILTERS}
            className="sm:max-w-48"
          />
        )}
        <div className="space-y-2 sm:w-64">
          <Label htmlFor="empresa">Empresa</Label>
          <Input
            id="empresa"
            name="empresa"
            defaultValue={company}
            autoComplete="off"
            maxLength={120}
          />
        </div>
        <Button type="submit" variant="outline">
          Filtrar
        </Button>
      </Form>

      {list.rows.length === 0 ? (
        <EmptyState
          icon={LifeBuoy}
          title="Sin tickets"
          description={
            filtered
              ? "No hay tickets con esos filtros."
              : "Aquí aparecen los tickets que abren las empresas."
          }
        />
      ) : (
        <section aria-label="Tickets" className="rounded-xl border bg-card">
          <ul className="divide-y">
            {list.rows.map((row) => (
              <li key={row.id}>
                <Link
                  href={`/interno/soporte/${row.id}`}
                  className="flex min-h-20 items-center gap-3 p-4 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset sm:px-5"
                >
                  <span className="min-w-0 flex-1 space-y-1.5">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <TicketPriorityBadge priority={row.priority} />
                      <TicketStatusBadge status={row.status} />
                      {row.sla && <SlaBadge state={row.sla.state} />}
                      <span className="text-sm font-medium [overflow-wrap:anywhere]">
                        {row.companyName} · {row.numberText}
                      </span>
                    </span>
                    <span className="line-clamp-2 block text-sm [overflow-wrap:anywhere]">
                      {row.subject}
                    </span>
                    <span className="block text-sm text-muted-foreground">
                      Abierto el {formatDateTime(row.createdAt)} ·{" "}
                      {row.assigneeName
                        ? `Asignado a ${row.assigneeName}`
                        : "Sin asignar"}
                      {row.sla?.dueAt &&
                        ` · ${row.sla.state === "breached" ? "Venció" : "Vence"} el ${formatDateTime(row.sla.dueAt)}`}
                    </span>
                  </span>
                  <ChevronRight
                    aria-hidden="true"
                    className="ml-auto size-4 shrink-0 text-muted-foreground"
                  />
                </Link>
              </li>
            ))}
          </ul>
          <Pager
            label="Páginas de tickets"
            page={list.page}
            pages={list.pages}
            href={href}
          />
        </section>
      )}
      {list.truncated && (
        <p role="status" className="text-sm text-muted-foreground">
          La revisión del SLA llegó al tope de 2,000 tickets sin cerrar: puede
          haber más vencidos que no aparecen aquí.
        </p>
      )}
      <p className="text-sm text-muted-foreground">
        {list.total.toLocaleString("es-MX")}{" "}
        {list.total === 1 ? "ticket" : "tickets"}. Primero la prioridad más alta
        y, dentro de cada una, el más antiguo.
      </p>
    </PageContainer>
  );
}
