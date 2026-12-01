import { ChevronLeft } from "lucide-react";
import Form from "next/form";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageContainer, PageHeader } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDateTime } from "@/lib";
import {
  KB_CATEGORY_LABELS,
  KB_STATUS_LABELS,
  listTicketArticles,
  searchArticles,
} from "@/platform/knowledge";
import { requireStaff } from "@/platform/staff";
import {
  REPORTER_STANDING_LABELS,
  SUPPORT_TICKET_CATEGORY_LABELS,
  SUPPORT_TICKET_PRIORITIES,
  SUPPORT_TICKET_PRIORITY_SHORT,
  SUPPORT_TICKET_STATUS_LABELS,
  getTicketForStaff,
  listTicketAssignees,
} from "@/platform/support";

import {
  TicketPriorityBadge,
  TicketStatusBadge,
  TicketThread,
} from "../../../(app)/configuracion/soporte/ticket-ui";
import { SlaBadge, TicketSlaPanel } from "../sla-ui";
import {
  StaffAssignForm,
  StaffPriorityForm,
  StaffReplyForm,
  StaffStatusForm,
  StaffTimeForm,
} from "./staff-ticket-forms";
import { TicketArticleButton } from "./ticket-articles";
import { linkTicketArticleAction, unlinkTicketArticleAction } from "../actions";

const backClass =
  "inline-flex min-h-11 items-center gap-1 rounded-lg text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50";

function minutesText(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

export default async function SoporteTicketInternoPage({
  params,
  searchParams,
}: PageProps<"/interno/soporte/[id]">) {
  const staff = await requireStaff("console.ticket.read");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const ticket = await getTicketForStaff(staff.userId, id);
  if (!ticket) notFound();
  const manages = staff.can("console.ticket.manage");
  const assignees = manages ? await listTicketAssignees(staff.userId) : [];
  const open = ticket.status !== "CLOSED";
  const readsKb = staff.can("console.kb.read");
  const links = readsKb
    ? await listTicketArticles(staff.userId, ticket.id)
    : [];
  const query = await searchParams;
  const articleSearch =
    typeof query.articulo === "string" ? query.articulo.slice(0, 100) : "";
  const linkedIds = new Set(links.map((link) => link.articleId));
  const found =
    readsKb && manages && open && articleSearch
      ? (await searchArticles(staff.userId, articleSearch, 8)).filter(
          (article) => !linkedIds.has(article.id),
        )
      : [];

  return (
    <PageContainer>
      <title>{`${ticket.numberText} · Consola interna`}</title>
      <Link href="/interno/soporte" className={backClass}>
        <ChevronLeft aria-hidden="true" className="size-4" />
        Soporte
      </Link>
      <PageHeader title={`${ticket.numberText} · ${ticket.subject}`} />
      <div className="flex flex-wrap items-center gap-2">
        <TicketStatusBadge status={ticket.status} />
        <TicketPriorityBadge priority={ticket.priority} />
        {ticket.sla && (
          <SlaBadge
            state={ticket.sla.unavailable ? "unknown" : ticket.sla.overall}
          />
        )}
        <span className="text-sm text-muted-foreground">
          {SUPPORT_TICKET_CATEGORY_LABELS[ticket.category]}
        </span>
      </div>
      <dl className="grid max-w-3xl gap-x-6 gap-y-3 rounded-xl border bg-card p-4 text-sm sm:grid-cols-2 sm:p-5">
        <div>
          <dt className="text-muted-foreground">Empresa</dt>
          <dd>
            <Link
              href={`/interno/empresas/${ticket.company.id}`}
              className="inline-flex min-h-11 items-center font-medium [overflow-wrap:anywhere] underline underline-offset-4 sm:min-h-0"
            >
              {ticket.company.name}
            </Link>
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Lo abrió</dt>
          <dd className="[overflow-wrap:anywhere]">
            {ticket.reporter.name} ·{" "}
            {REPORTER_STANDING_LABELS[ticket.reporter.standing]}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Abierto</dt>
          <dd>{formatDateTime(ticket.createdAt)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Primera respuesta</dt>
          <dd>
            {ticket.firstStaffResponseAt
              ? formatDateTime(ticket.firstStaffResponseAt)
              : "Todavía no"}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Asignado a</dt>
          <dd>{ticket.assignee?.name ?? "Nadie"}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Tiempo registrado</dt>
          <dd>{minutesText(ticket.totalMinutes)}</dd>
        </div>
      </dl>
      {ticket.seesSla && <TicketSlaPanel sla={ticket.sla} />}
      <section aria-label="Conversación" className="max-w-3xl">
        <TicketThread messages={ticket.messages} ownSide="STAFF" />
      </section>
      {manages && open && (
        <div className="max-w-3xl">
          <StaffReplyForm ticketId={ticket.id} />
        </div>
      )}
      {manages && (
        <section
          aria-label="Atender"
          className="grid max-w-3xl gap-5 rounded-xl border bg-card p-4 sm:grid-cols-2 sm:p-5"
        >
          {open && (
            <>
              <StaffStatusForm
                ticketId={ticket.id}
                current={ticket.status}
                options={[ticket.status, ...ticket.statusTargets].map(
                  (status) => ({
                    value: status,
                    label: SUPPORT_TICKET_STATUS_LABELS[status],
                  }),
                )}
              />
              <StaffPriorityForm
                ticketId={ticket.id}
                current={ticket.priority}
                options={SUPPORT_TICKET_PRIORITIES.map((priority) => ({
                  value: priority,
                  label: SUPPORT_TICKET_PRIORITY_SHORT[priority],
                }))}
              />
              <StaffAssignForm
                ticketId={ticket.id}
                current={ticket.assignee?.userId ?? ""}
                options={[
                  { value: "", label: "Nadie" },
                  ...assignees.map((person) => ({
                    value: person.userId,
                    label:
                      person.userId === staff.userId
                        ? `${person.name} (tú)`
                        : person.name,
                  })),
                ]}
              />
            </>
          )}
          <StaffTimeForm ticketId={ticket.id} />
        </section>
      )}
      {readsKb && (
        <section
          aria-labelledby="articulos"
          className="max-w-3xl space-y-4 rounded-xl border bg-card p-4 sm:p-5"
        >
          <h2 id="articulos" className="font-medium">
            Artículos de la base de conocimiento
          </h2>
          {links.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Ningún artículo ligado.
            </p>
          ) : (
            <ul className="divide-y rounded-lg border">
              {links.map((link) => (
                <li
                  key={link.linkId}
                  className="flex flex-col gap-2 p-3 text-sm sm:flex-row sm:items-center"
                >
                  <span className="min-w-0 flex-1 space-y-1">
                    <Link
                      href={`/interno/conocimiento/${link.articleId}`}
                      className="inline-flex min-h-11 items-center font-medium [overflow-wrap:anywhere] underline underline-offset-4 sm:min-h-0"
                    >
                      {link.title}
                    </Link>
                    <span className="block text-muted-foreground">
                      {link.status !== "PUBLISHED" &&
                        `${KB_STATUS_LABELS[link.status]} · `}
                      Lo ligó {link.linkedByName} el{" "}
                      {formatDateTime(link.linkedAt)}
                    </span>
                  </span>
                  {manages && open && (
                    <TicketArticleButton
                      label="Desligar"
                      action={unlinkTicketArticleAction.bind(
                        null,
                        ticket.id,
                        link.linkId,
                      )}
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
          {manages && open && (
            <>
              <Form
                action={`/interno/soporte/${ticket.id}`}
                className="flex flex-col gap-3 sm:flex-row sm:items-end"
              >
                <div className="space-y-2 sm:w-80">
                  <Label htmlFor="articulo">Buscar un artículo publicado</Label>
                  <Input
                    id="articulo"
                    name="articulo"
                    type="search"
                    defaultValue={articleSearch}
                    autoComplete="off"
                    maxLength={100}
                  />
                </div>
                <Button type="submit" variant="outline">
                  Buscar
                </Button>
              </Form>
              {articleSearch !== "" &&
                (found.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No hay artículos publicados sin ligar con esa búsqueda.
                  </p>
                ) : (
                  <ul className="divide-y rounded-lg border">
                    {found.map((article) => (
                      <li
                        key={article.id}
                        className="flex flex-col gap-2 p-3 text-sm sm:flex-row sm:items-center"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block font-medium [overflow-wrap:anywhere]">
                            {article.title}
                          </span>
                          <span className="block [overflow-wrap:anywhere] text-muted-foreground">
                            {KB_CATEGORY_LABELS[article.category]} ·{" "}
                            {article.key}
                          </span>
                        </span>
                        <TicketArticleButton
                          label="Ligar"
                          action={linkTicketArticleAction.bind(
                            null,
                            ticket.id,
                            article.id,
                          )}
                        />
                      </li>
                    ))}
                  </ul>
                ))}
            </>
          )}
        </section>
      )}
      {ticket.time.length > 0 && (
        <section
          aria-labelledby="tiempo"
          className="max-w-3xl rounded-xl border bg-card"
        >
          <h2 id="tiempo" className="border-b p-4 font-medium sm:px-5">
            Tiempo registrado
          </h2>
          <ul className="divide-y">
            {ticket.time.map((entry) => (
              <li key={entry.id} className="p-4 text-sm sm:px-5">
                <span className="font-medium">
                  {minutesText(entry.minutes)}
                </span>{" "}
                · {entry.staffName} · {formatDateTime(entry.createdAt)}
                {entry.note && (
                  <span className="block [overflow-wrap:anywhere] text-muted-foreground">
                    {entry.note}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </PageContainer>
  );
}
