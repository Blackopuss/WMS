import { ChevronLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { NoAccessState, PageContainer, PageHeader } from "@/components/states";
import { getAccess } from "@/platform/authorization";
import {
  SUPPORT_TICKET_CATEGORIES,
  SUPPORT_TICKET_CATEGORY_LABELS,
  SUPPORT_TICKET_PRIORITIES,
  SUPPORT_TICKET_PRIORITY_LABELS,
} from "@/platform/support";

import { NewTicketForm } from "./new-ticket-form";

export const metadata: Metadata = { title: "Nuevo ticket" };

const backClass =
  "inline-flex min-h-11 items-center gap-1 rounded-lg text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50";

export default async function NuevoTicketPage() {
  const access = await getAccess();
  const back = (
    <Link href="/configuracion/soporte" className={backClass}>
      <ChevronLeft aria-hidden="true" className="size-4" />
      Tickets de soporte
    </Link>
  );
  if (!access.can("platform.support_ticket.create")) {
    return (
      <PageContainer>
        {back}
        <NoAccessState />
      </PageContainer>
    );
  }
  return (
    <PageContainer>
      {back}
      <PageHeader title="Nuevo ticket" />
      <NewTicketForm
        categories={SUPPORT_TICKET_CATEGORIES.map((value) => ({
          value,
          label: SUPPORT_TICKET_CATEGORY_LABELS[value],
        }))}
        priorities={SUPPORT_TICKET_PRIORITIES.map((value) => ({
          value,
          label: SUPPORT_TICKET_PRIORITY_LABELS[value],
        }))}
      />
    </PageContainer>
  );
}
