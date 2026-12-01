import { PageContainer, PageHeader } from "@/components/states";
import { requireStaff } from "@/platform/staff";
import { getStaffNoticeEmail } from "@/platform/support";

import { NoticeEmailForm } from "./notice-email-form";

export default async function StaffNoticesPage() {
  const staff = await requireStaff("console.ticket.read");
  const enabled = (await getStaffNoticeEmail(staff.userId)) ?? false;
  const seesSla = staff.can("console.sla.read");
  return (
    <PageContainer>
      <title>Avisos por correo · Consola interna</title>
      <PageHeader title="Avisos por correo" />
      <section className="space-y-4 rounded-xl border bg-card p-4 sm:p-5">
        <p className="text-sm">Te mandamos un correo cuando:</p>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li>Llega un ticket nuevo.</li>
          <li>La empresa responde en un ticket.</li>
          {seesSla && <li>El SLA de un ticket está por vencer o se venció.</li>}
        </ul>
        <p className="text-sm text-muted-foreground">
          Solo de tus tickets y de los que no tienen responsable. El correo
          lleva el número y la prioridad del ticket, nunca su contenido.
        </p>
        <NoticeEmailForm key={String(enabled)} enabled={enabled} />
      </section>
    </PageContainer>
  );
}
