import { ChevronLeft, ChevronRight, LifeBuoy, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import {
  EmptyState,
  NoAccessState,
  PageContainer,
  PageHeader,
} from "@/components/states";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib";
import { getAccess } from "@/platform/authorization";
import {
  SUPPORT_TICKET_CATEGORY_LABELS,
  listCompanyTickets,
  type ClientTicketView,
} from "@/platform/support";

import { TicketPriorityBadge, TicketStatusBadge } from "./ticket-ui";

export const metadata: Metadata = { title: "Tickets de soporte" };

const chip =
  "inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

const VIEWS: { id: ClientTicketView; label: string }[] = [
  { id: "open", label: "Sin cerrar" },
  { id: "closed", label: "Cerrados" },
];

const backClass =
  "inline-flex min-h-11 items-center gap-1 rounded-lg text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50";

export default async function SoportePage({
  searchParams,
}: PageProps<"/configuracion/soporte">) {
  const access = await getAccess();
  if (!access.can("platform.support_ticket.read")) {
    return (
      <PageContainer>
        <NoAccessState />
      </PageContainer>
    );
  }
  const { vista, pagina } = await searchParams;
  const view: ClientTicketView = vista === "cerrados" ? "closed" : "open";
  const page =
    typeof pagina === "string" && /^\d{1,6}$/.test(pagina) ? Number(pagina) : 1;
  const list = await listCompanyTickets(
    { organizationId: access.organization.id, userId: access.user.id },
    { view, page },
  );
  const href = (target: ClientTicketView, at = 1) => {
    const params = new URLSearchParams();
    if (target === "closed") params.set("vista", "cerrados");
    if (at > 1) params.set("pagina", String(at));
    const query = params.toString();
    return query ? `/configuracion/soporte?${query}` : "/configuracion/soporte";
  };
  const tz = access.organization.timeZone;
  const canCreate = access.can("platform.support_ticket.create");

  return (
    <PageContainer>
      <Link href="/configuracion" className={backClass}>
        <ChevronLeft aria-hidden="true" className="size-4" />
        Configuración
      </Link>
      <PageHeader
        title="Tickets de soporte"
        actions={
          canCreate ? (
            <Button asChild>
              <Link href="/configuracion/soporte/nuevo">
                <Plus aria-hidden="true" data-icon="inline-start" />
                Nuevo ticket
              </Link>
            </Button>
          ) : undefined
        }
      />
      <nav aria-label="Qué tickets ver" className="flex flex-wrap gap-2">
        {VIEWS.map((tab) => (
          <Link
            key={tab.id}
            href={href(tab.id)}
            aria-current={view === tab.id ? "true" : undefined}
            className={`${chip} ${view === tab.id ? "border-primary bg-accent text-accent-foreground" : "bg-card hover:bg-muted"}`}
          >
            {tab.label}
          </Link>
        ))}
      </nav>

      {list.total === 0 ? (
        <EmptyState
          icon={LifeBuoy}
          title={
            view === "open"
              ? "No tienes tickets sin cerrar"
              : "Todavía no hay tickets cerrados"
          }
          description="Si algo no funciona o tienes una duda, abre un ticket y el equipo de soporte te contesta aquí."
        />
      ) : (
        <section
          aria-label={VIEWS.find((each) => each.id === view)!.label}
          className="max-w-3xl rounded-xl border bg-card"
        >
          <ul className="divide-y">
            {list.rows.map((row) => (
              <li key={row.id}>
                <Link
                  href={`/configuracion/soporte/${row.id}`}
                  className="flex min-h-20 items-center gap-3 p-4 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset sm:px-5"
                >
                  <span className="min-w-0 flex-1 space-y-1.5">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <TicketStatusBadge status={row.status} />
                      <TicketPriorityBadge priority={row.priority} />
                      <span className="text-sm font-medium">
                        {row.numberText} ·{" "}
                        {SUPPORT_TICKET_CATEGORY_LABELS[row.category]}
                      </span>
                    </span>
                    <span className="line-clamp-2 block text-sm [overflow-wrap:anywhere]">
                      {row.subject}
                    </span>
                    <span className="block text-sm text-muted-foreground">
                      Último cambio:{" "}
                      <time dateTime={row.updatedAt.toISOString()}>
                        {formatDateTime(row.updatedAt, tz)}
                      </time>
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
          {list.pages > 1 && (
            <nav
              aria-label="Páginas de tickets"
              className="flex items-center justify-between gap-3 border-t p-4 sm:px-5"
            >
              {list.page > 1 ? (
                <Button asChild variant="outline">
                  <Link href={href(view, list.page - 1)} rel="prev">
                    <ChevronLeft aria-hidden="true" data-icon="inline-start" />
                    Anterior
                  </Link>
                </Button>
              ) : (
                <span aria-hidden="true" />
              )}
              <p className="text-sm text-muted-foreground tabular-nums">
                Página {list.page} de {list.pages}
              </p>
              {list.page < list.pages ? (
                <Button asChild variant="outline">
                  <Link href={href(view, list.page + 1)} rel="next">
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
