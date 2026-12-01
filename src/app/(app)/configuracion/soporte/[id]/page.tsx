import { ChevronLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { NoAccessState, PageContainer, PageHeader } from "@/components/states";
import { formatDateTime } from "@/lib";
import { getAccess } from "@/platform/authorization";
import {
  SUPPORT_TICKET_CATEGORY_LABELS,
  getCompanyTicket,
} from "@/platform/support";

import {
  TicketPriorityBadge,
  TicketStatusBadge,
  TicketThread,
} from "../ticket-ui";
import { ReplyForm, TicketStepButton } from "./ticket-forms";

export const metadata: Metadata = { title: "Ticket de soporte" };

const backClass =
  "inline-flex min-h-11 items-center gap-1 rounded-lg text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50";

export default async function TicketPage({
  params,
}: PageProps<"/configuracion/soporte/[id]">) {
  const access = await getAccess();
  const back = (
    <Link href="/configuracion/soporte" className={backClass}>
      <ChevronLeft aria-hidden="true" className="size-4" />
      Tickets de soporte
    </Link>
  );
  if (!access.can("platform.support_ticket.read")) {
    return (
      <PageContainer>
        {back}
        <NoAccessState />
      </PageContainer>
    );
  }
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const ticket = await getCompanyTicket(
    { organizationId: access.organization.id, userId: access.user.id },
    id,
  );
  if (!ticket) notFound();
  const tz = access.organization.timeZone;

  return (
    <PageContainer>
      {back}
      <PageHeader title={`${ticket.numberText} · ${ticket.subject}`} />
      <div className="flex flex-wrap items-center gap-2">
        <TicketStatusBadge status={ticket.status} />
        <TicketPriorityBadge priority={ticket.priority} />
        <span className="text-sm text-muted-foreground">
          {SUPPORT_TICKET_CATEGORY_LABELS[ticket.category]} · Lo abrió{" "}
          {ticket.reporterName} el{" "}
          <time dateTime={ticket.createdAt.toISOString()}>
            {formatDateTime(ticket.createdAt, tz)}
          </time>
        </span>
      </div>
      <section aria-label="Conversación" className="max-w-3xl">
        <TicketThread
          messages={ticket.messages}
          timeZone={tz}
          ownSide="CLIENT"
        />
      </section>
      <div className="max-w-3xl space-y-4">
        {ticket.canReply && <ReplyForm ticketId={ticket.id} />}
        {(ticket.canReopen || ticket.canClose) && (
          <div className="flex flex-wrap gap-3">
            {ticket.canReopen && (
              <TicketStepButton ticketId={ticket.id} step="reopen" />
            )}
            {ticket.canClose && (
              <TicketStepButton ticketId={ticket.id} step="close" />
            )}
          </div>
        )}
        {ticket.status === "CLOSED" && (
          <p className="text-sm text-muted-foreground">
            Este ticket está cerrado. Si el problema sigue,{" "}
            <Link
              href="/configuracion/soporte/nuevo"
              className="inline-flex min-h-11 items-center font-medium text-foreground underline underline-offset-4 sm:min-h-0"
            >
              abre un ticket nuevo
            </Link>
            .
          </p>
        )}
      </div>
    </PageContainer>
  );
}
