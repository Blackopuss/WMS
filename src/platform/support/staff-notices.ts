import "server-only";

import { log, newId } from "@/lib";
import { recordPlatformEvent } from "@/platform/audit";
import {
  InvalidEmailError,
  sendEmail,
  staffTicketNoticeEmail,
  type StaffTicketNoticeKind,
} from "@/platform/email";
import {
  assertStaffPermission,
  isStaffRole,
  requestTrace,
  staffMay,
  staffRoleCan,
  type StaffRole,
} from "@/platform/staff";
import { db, forOrganization } from "@/server";

import { SLA_SCAN_MAX, measureTickets, type TicketForSla } from "./sla";
import type { SlaClock } from "./sla-rules";
import {
  SUPPORT_TICKET_PRIORITY_SHORT,
  formatTicketNumber,
  type SupportTicketPriority,
  type SupportTicketStatus,
} from "./states";

export const STAFF_NOTICE_LOOKBACK_MS = 24 * 60 * 60 * 1000;
export const STAFF_NOTICES_PER_ROUND = 100;
export const STAFF_EMAILS_PER_ROUND = 50;
export const STAFF_EMAIL_ATTEMPTS = 3;
export const STAFF_NOTICE_KEEP_DAYS = 90;
export const STAFF_ALERTS_SHOWN = 20;
const STAFF_EMAIL_RETRY_MS = [60_000, 5 * 60_000];
const STAFF_EMAIL_CLAIM_STALE_MS = 10 * 60_000;
const RECIPIENTS_MAX = 500;
const PURGE_BATCH = 1000;
const PURGE_BATCHES_MAX = 20;

type NoticeKind = "NEW" | "CLIENT_REPLY" | "SLA_AT_RISK" | "SLA_BREACHED";

const EMAIL_KIND: Record<NoticeKind, StaffTicketNoticeKind> = {
  NEW: "new",
  CLIENT_REPLY: "client_reply",
  SLA_AT_RISK: "sla_at_risk",
  SLA_BREACHED: "sla_breached",
};

export type StaffAlertReason = "new" | "reply" | "sla_breached" | "sla_at_risk";

export const STAFF_ALERT_REASON_LABELS: Record<StaffAlertReason, string> = {
  new: "Nuevo, sin respuesta",
  reply: "La empresa respondió",
  sla_breached: "SLA vencido",
  sla_at_risk: "SLA por vencer",
};

const REASON_ORDER: Record<StaffAlertReason, number> = {
  sla_breached: 0,
  sla_at_risk: 1,
  new: 2,
  reply: 3,
};

export type Waiting = { kind: "new" | "reply"; clientAt: Date };

function appUrl(path: string): string {
  return `${process.env.BETTER_AUTH_URL ?? ""}${path}`;
}

function isUniqueClash(error: unknown): boolean {
  return (error as { code?: string } | null)?.code === "P2002";
}

export async function awaitingStaff(
  ticketIds: string[],
): Promise<Map<string, Waiting>> {
  const result = new Map<string, Waiting>();
  if (ticketIds.length === 0) return result;
  const groups = await db.supportTicketMessage.groupBy({
    by: ["ticketId", "side"],
    where: { ticketId: { in: ticketIds }, internal: false },
    _max: { createdAt: true },
  });
  const client = new Map<string, Date>();
  const staff = new Map<string, Date>();
  for (const group of groups) {
    const at = group._max.createdAt;
    if (!at) continue;
    (group.side === "CLIENT" ? client : staff).set(group.ticketId, at);
  }
  for (const [ticketId, clientAt] of client) {
    const staffAt = staff.get(ticketId);
    if (!staffAt) result.set(ticketId, { kind: "new", clientAt });
    else if (clientAt.getTime() > staffAt.getTime()) {
      result.set(ticketId, { kind: "reply", clientAt });
    }
  }
  return result;
}

const TICKET_SELECT = {
  id: true,
  organizationId: true,
  number: true,
  subject: true,
  priority: true,
  status: true,
  assignedStaffUserId: true,
  createdAt: true,
  firstStaffResponseAt: true,
  closedAt: true,
  organization: { select: { name: true } },
} as const;

const SCAN_ORDER = [
  { priority: "asc" as const },
  { createdAt: "asc" as const },
  { id: "asc" as const },
];

function mineOrUnassigned(userId: string) {
  return {
    status: { not: "CLOSED" as const },
    OR: [{ assignedStaffUserId: userId }, { assignedStaffUserId: null }],
  };
}

export async function countTicketsAwaitingStaff(
  viewerUserId: string,
): Promise<number | null> {
  if (!(await staffMay(viewerUserId, "console.ticket.read"))) return null;
  const tickets = await db.supportTicket.findMany({
    where: mineOrUnassigned(viewerUserId),
    orderBy: SCAN_ORDER,
    take: SLA_SCAN_MAX,
    select: { id: true },
  });
  return (await awaitingStaff(tickets.map((ticket) => ticket.id))).size;
}

export type StaffAlertRow = {
  ticketId: string;
  numberText: string;
  subject: string;
  companyName: string;
  priority: SupportTicketPriority;
  reason: StaffAlertReason;
  assignedToViewer: boolean;
};

export async function listStaffTicketAlerts(
  viewerUserId: string,
  now: Date = new Date(),
): Promise<{
  rows: StaffAlertRow[];
  total: number;
  waiting: number;
  seesSla: boolean;
  truncated: boolean;
} | null> {
  if (!(await assertStaffPermission(viewerUserId, "console.ticket.read"))) {
    return null;
  }
  const seesSla = await staffMay(viewerUserId, "console.sla.read");
  const candidates = await db.supportTicket.findMany({
    where: mineOrUnassigned(viewerUserId),
    orderBy: SCAN_ORDER,
    take: SLA_SCAN_MAX + 1,
    select: TICKET_SELECT,
  });
  const truncated = candidates.length > SLA_SCAN_MAX;
  const tickets = candidates.slice(0, SLA_SCAN_MAX);
  const [waiting, measured] = await Promise.all([
    awaitingStaff(tickets.map((ticket) => ticket.id)),
    seesSla ? measureTickets(tickets, now) : Promise.resolve(new Map()),
  ]);
  const rows: StaffAlertRow[] = [];
  for (const ticket of tickets) {
    const sla = measured.get(ticket.id);
    const states =
      sla && !sla.unavailable
        ? [sla.firstResponse, sla.resolution]
            .filter((clock) => clock.stoppedAt === null)
            .map((clock) => clock.state)
        : [];
    const wait = waiting.get(ticket.id);
    const reason: StaffAlertReason | null = states.includes("breached")
      ? "sla_breached"
      : states.includes("at_risk")
        ? "sla_at_risk"
        : (wait?.kind ?? null);
    if (!reason) continue;
    rows.push({
      ticketId: ticket.id,
      numberText: formatTicketNumber(ticket.number),
      subject: ticket.subject,
      companyName: ticket.organization.name,
      priority: ticket.priority,
      reason,
      assignedToViewer: ticket.assignedStaffUserId === viewerUserId,
    });
  }
  rows.sort(
    (a, b) =>
      REASON_ORDER[a.reason] - REASON_ORDER[b.reason] ||
      a.priority.localeCompare(b.priority),
  );
  return {
    rows: rows.slice(0, STAFF_ALERTS_SHOWN),
    total: rows.length,
    waiting: waiting.size,
    seesSla,
    truncated,
  };
}

export async function getStaffNoticeEmail(
  viewerUserId: string,
): Promise<boolean | null> {
  if (!(await assertStaffPermission(viewerUserId, "console.ticket.read"))) {
    return null;
  }
  const row = await db.staffNoticePreference.findUnique({
    where: { userId: viewerUserId },
    select: { email: true },
  });
  return row?.email ?? false;
}

export async function setStaffNoticeEmail(
  viewerUserId: string,
  enabled: unknown,
): Promise<{ ok: true; repeated?: true } | { ok: false; formError: string }> {
  const staff = await assertStaffPermission(
    viewerUserId,
    "console.ticket.read",
    { action: "notice.preference" },
  );
  if (!staff) {
    return {
      ok: false,
      formError: "No tienes permiso para recibir avisos de soporte.",
    };
  }
  const email = enabled === true;
  const trace = await requestTrace();
  return db.$transaction(async (tx) => {
    const current = await tx.staffNoticePreference.findUnique({
      where: { userId: staff.userId },
      select: { email: true },
    });
    if ((current?.email ?? false) === email) {
      return { ok: true as const, repeated: true as const };
    }
    await tx.staffNoticePreference.upsert({
      where: { userId: staff.userId },
      create: { userId: staff.userId, email },
      update: { email },
    });
    await recordPlatformEvent(tx, {
      actorUserId: staff.userId,
      actorRole: staff.role,
      action: "console.notice_preference_changed",
      outcome: "SUCCESS",
      target: { type: "staff_notice_preference", id: staff.userId },
      correlationId: trace.correlationId,
      ipAddress: trace.ip,
      metadata: { correo: email ? "encendido" : "apagado" },
    });
    return { ok: true as const };
  });
}

type Recipient = {
  userId: string;
  role: StaffRole;
  seesSla: boolean;
};

async function mailRecipients(): Promise<Recipient[]> {
  const rows = await db.staffNoticePreference.findMany({
    where: {
      email: true,
      staff: {
        disabledAt: null,
        user: { emailVerified: true, twoFactorEnabled: true },
      },
    },
    orderBy: { userId: "asc" },
    take: RECIPIENTS_MAX,
    select: { userId: true, staff: { select: { role: true } } },
  });
  return rows.flatMap((row) =>
    isStaffRole(row.staff.role) &&
    staffRoleCan(row.staff.role, "console.ticket.read")
      ? [
          {
            userId: row.userId,
            role: row.staff.role,
            seesSla: staffRoleCan(row.staff.role, "console.sla.read"),
          },
        ]
      : [],
  );
}

type Candidate = {
  organizationId: string;
  ticketId: string;
  kind: NoticeKind;
  eventKey: string;
  recipients: string[];
};

function slaEvents(
  clocks: [string, SlaClock][],
  now: Date,
): { kind: NoticeKind; eventKey: string }[] {
  const events: { kind: NoticeKind; eventKey: string }[] = [];
  for (const [name, clock] of clocks) {
    if (clock.state === "at_risk" && clock.stoppedAt === null) {
      events.push({ kind: "SLA_AT_RISK", eventKey: `sla:${name}:at_risk` });
    } else if (
      clock.state === "breached" &&
      clock.stoppedAt === null &&
      clock.dueAt !== null &&
      clock.dueAt.getTime() > now.getTime() - STAFF_NOTICE_LOOKBACK_MS
    ) {
      events.push({ kind: "SLA_BREACHED", eventKey: `sla:${name}:breached` });
    }
  }
  return events;
}

async function findCandidates(
  recipients: Recipient[],
  now: Date,
): Promise<Candidate[]> {
  const since = now.getTime() - STAFF_NOTICE_LOOKBACK_MS;
  const anySla = recipients.some((recipient) => recipient.seesSla);
  const [recent, open] = await Promise.all([
    db.supportTicket.findMany({
      where: {
        status: { not: "CLOSED" },
        messages: {
          some: {
            side: "CLIENT",
            internal: false,
            createdAt: { gt: new Date(since) },
          },
        },
      },
      orderBy: SCAN_ORDER,
      take: SLA_SCAN_MAX + 1,
      select: TICKET_SELECT,
    }),
    anySla
      ? db.supportTicket.findMany({
          where: { status: { not: "CLOSED" } },
          orderBy: SCAN_ORDER,
          take: SLA_SCAN_MAX + 1,
          select: TICKET_SELECT,
        })
      : Promise.resolve([]),
  ]);
  if (recent.length > SLA_SCAN_MAX || open.length > SLA_SCAN_MAX) {
    log.warn("support.staff_notices_truncated", {
      recent: recent.length,
      open: open.length,
    });
  }
  const byId = new Map(
    [...recent.slice(0, SLA_SCAN_MAX), ...open.slice(0, SLA_SCAN_MAX)].map(
      (ticket) => [ticket.id, ticket],
    ),
  );
  const tickets = [...byId.values()];
  if (tickets.length === 0) return [];
  const [waiting, measured] = await Promise.all([
    awaitingStaff(recent.slice(0, SLA_SCAN_MAX).map((ticket) => ticket.id)),
    anySla
      ? measureTickets(open.slice(0, SLA_SCAN_MAX), now)
      : Promise.resolve(new Map()),
  ]);
  const candidates: Candidate[] = [];
  for (const ticket of tickets) {
    const audience = recipients.filter(
      (recipient) =>
        ticket.assignedStaffUserId === null ||
        ticket.assignedStaffUserId === recipient.userId,
    );
    if (audience.length === 0) continue;
    const events: { kind: NoticeKind; eventKey: string; sla: boolean }[] = [];
    const wait = waiting.get(ticket.id);
    if (wait && wait.clientAt.getTime() > since) {
      events.push(
        wait.kind === "new"
          ? { kind: "NEW", eventKey: "new", sla: false }
          : {
              kind: "CLIENT_REPLY",
              eventKey: `reply:${wait.clientAt.getTime()}`,
              sla: false,
            },
      );
    }
    const sla = measured.get(ticket.id);
    if (sla && !sla.unavailable) {
      for (const event of slaEvents(
        [
          ["first", sla.firstResponse],
          ["resolution", sla.resolution],
        ],
        now,
      )) {
        events.push({ ...event, sla: true });
      }
    }
    for (const event of events) {
      const to = audience
        .filter((recipient) => !event.sla || recipient.seesSla)
        .map((recipient) => recipient.userId);
      if (to.length === 0) continue;
      candidates.push({
        organizationId: ticket.organizationId,
        ticketId: ticket.id,
        kind: event.kind,
        eventKey: event.eventKey,
        recipients: to,
      });
    }
  }
  if (candidates.length === 0) return [];
  const known = await db.supportStaffNotice.findMany({
    where: {
      ticketId: { in: [...new Set(candidates.map((c) => c.ticketId))] },
    },
    select: { ticketId: true, eventKey: true },
  });
  const seen = new Set(known.map((row) => `${row.ticketId}|${row.eventKey}`));
  return candidates.filter(
    (candidate) => !seen.has(`${candidate.ticketId}|${candidate.eventKey}`),
  );
}

async function createNotice(candidate: Candidate, now: Date): Promise<boolean> {
  try {
    await forOrganization(candidate.organizationId).$transaction(async (tx) => {
      const noticeId = newId();
      await tx.supportStaffNotice.create({
        data: {
          id: noticeId,
          organizationId: candidate.organizationId,
          ticketId: candidate.ticketId,
          kind: candidate.kind,
          eventKey: candidate.eventKey,
        },
      });
      await tx.supportStaffEmail.createMany({
        data: candidate.recipients.map((staffUserId) => ({
          id: newId(),
          organizationId: candidate.organizationId,
          noticeId,
          staffUserId,
          nextAttemptAt: now,
        })),
      });
    });
    return true;
  } catch (error) {
    if (isUniqueClash(error)) return false;
    throw error;
  }
}

async function stillCurrent(
  kind: NoticeKind,
  eventKey: string,
  ticket: TicketForSla,
  now: Date,
): Promise<boolean> {
  if (kind === "NEW" || kind === "CLIENT_REPLY") {
    const wait = (await awaitingStaff([ticket.id])).get(ticket.id);
    return kind === "NEW" ? wait?.kind === "new" : wait !== undefined;
  }
  const sla = (await measureTickets([ticket], now)).get(ticket.id);
  if (!sla || sla.unavailable) return false;
  const clock = eventKey.startsWith("sla:first:")
    ? sla.firstResponse
    : sla.resolution;
  const wanted = kind === "SLA_AT_RISK" ? "at_risk" : "breached";
  return clock.stoppedAt === null && clock.state === wanted;
}

type DeliveryOutcome = "sent" | "skipped" | "failed" | "retry" | "not_taken";

async function deliverStaffEmail(
  emailId: string,
  now: Date,
): Promise<DeliveryOutcome> {
  const claimToken = newId();
  const stale = new Date(now.getTime() - STAFF_EMAIL_CLAIM_STALE_MS);
  const claimed = await db.supportStaffEmail.updateMany({
    where: {
      id: emailId,
      status: "QUEUED",
      attempts: { lt: STAFF_EMAIL_ATTEMPTS },
      OR: [{ claimedAt: null }, { claimedAt: { lt: stale } }],
    },
    data: { claimToken, claimedAt: now, attempts: { increment: 1 } },
  });
  if (claimed.count === 0) return "not_taken";
  const close = (data: {
    status?: "SENT" | "SKIPPED" | "FAILED";
    sentAt?: Date;
    claimedAt?: null;
    nextAttemptAt?: Date;
    reason: string | null;
  }) =>
    db.supportStaffEmail.updateMany({
      where: { id: emailId, claimToken },
      data: { ...data, claimToken: null },
    });
  const row = await db.supportStaffEmail.findUniqueOrThrow({
    where: { id: emailId },
    select: {
      attempts: true,
      staffUserId: true,
      notice: {
        select: {
          kind: true,
          eventKey: true,
          ticket: {
            select: {
              id: true,
              organizationId: true,
              number: true,
              priority: true,
              status: true,
              assignedStaffUserId: true,
              createdAt: true,
              firstStaffResponseAt: true,
              closedAt: true,
            },
          },
        },
      },
      staff: {
        select: {
          role: true,
          disabledAt: true,
          noticePreference: { select: { email: true } },
          user: {
            select: {
              email: true,
              emailVerified: true,
              twoFactorEnabled: true,
            },
          },
        },
      },
    },
  });
  const kind = row.notice.kind as NoticeKind;
  const ticket = row.notice.ticket;
  const skip = (reason: string) =>
    close({ status: "SKIPPED", reason }).then(() => "skipped" as const);
  const role = row.staff.role;
  if (
    row.staff.disabledAt !== null ||
    !isStaffRole(role) ||
    !staffRoleCan(role, "console.ticket.read") ||
    ((kind === "SLA_AT_RISK" || kind === "SLA_BREACHED") &&
      !staffRoleCan(role, "console.sla.read"))
  ) {
    return skip("La persona ya no puede ver tickets de soporte.");
  }
  if (row.staff.noticePreference?.email !== true) {
    return skip("La persona apagó los avisos por correo.");
  }
  if (!row.staff.user.emailVerified) {
    return skip("La cuenta no tiene el correo confirmado.");
  }
  if (!row.staff.user.twoFactorEnabled) {
    return skip("La cuenta no tiene activos los dos pasos.");
  }
  if ((ticket.status as SupportTicketStatus) === "CLOSED") {
    return skip("El ticket ya se cerró.");
  }
  if (
    ticket.assignedStaffUserId !== null &&
    ticket.assignedStaffUserId !== row.staffUserId
  ) {
    return skip("El ticket es de otra persona.");
  }
  if (
    !(await stillCurrent(
      kind,
      row.notice.eventKey,
      {
        ...ticket,
        priority: ticket.priority as SupportTicketPriority,
        status: ticket.status as SupportTicketStatus,
      },
      now,
    ))
  ) {
    return skip("El ticket ya se atendió.");
  }
  try {
    await sendEmail(
      staffTicketNoticeEmail({
        to: row.staff.user.email,
        kind: EMAIL_KIND[kind],
        ticketNumber: formatTicketNumber(ticket.number),
        priority:
          SUPPORT_TICKET_PRIORITY_SHORT[
            ticket.priority as SupportTicketPriority
          ],
        ticketUrl: appUrl(`/interno/soporte/${ticket.id}`),
        preferencesUrl: appUrl("/interno/soporte/avisos"),
      }),
    );
  } catch (error) {
    log.warn("support.staff_email_failed", {
      emailId,
      attempt: row.attempts,
    });
    if (
      error instanceof InvalidEmailError ||
      row.attempts >= STAFF_EMAIL_ATTEMPTS
    ) {
      await close({
        status: "FAILED",
        reason:
          error instanceof InvalidEmailError
            ? "El correo no se pudo armar con los datos de la cuenta."
            : "No se pudo entregar el correo después de varios intentos.",
      });
      return "failed";
    }
    const wait =
      STAFF_EMAIL_RETRY_MS[
        Math.min(row.attempts, STAFF_EMAIL_RETRY_MS.length) - 1
      ]!;
    await close({
      claimedAt: null,
      nextAttemptAt: new Date(now.getTime() + wait),
      reason: "No se pudo entregar; se volverá a intentar.",
    });
    return "retry";
  }
  await close({ status: "SENT", sentAt: new Date(), reason: null });
  return "sent";
}

async function sendDueStaffEmails(now: Date) {
  const stale = new Date(now.getTime() - STAFF_EMAIL_CLAIM_STALE_MS);
  const abandoned = await db.supportStaffEmail.updateMany({
    where: {
      status: "QUEUED",
      attempts: { gte: STAFF_EMAIL_ATTEMPTS },
      OR: [{ claimedAt: null }, { claimedAt: { lt: stale } }],
    },
    data: {
      status: "FAILED",
      claimToken: null,
      reason: "El último intento se interrumpió sin saber si salió.",
    },
  });
  const due = await db.supportStaffEmail.findMany({
    where: {
      status: "QUEUED",
      attempts: { lt: STAFF_EMAIL_ATTEMPTS },
      nextAttemptAt: { lte: now },
      OR: [{ claimedAt: null }, { claimedAt: { lt: stale } }],
    },
    orderBy: [{ nextAttemptAt: "asc" }, { id: "asc" }],
    take: STAFF_EMAILS_PER_ROUND,
    select: { id: true },
  });
  const counts = { sent: 0, skipped: 0, failed: 0 };
  for (const row of due) {
    try {
      const outcome = await deliverStaffEmail(row.id, now);
      if (outcome === "sent") counts.sent += 1;
      else if (outcome === "skipped") counts.skipped += 1;
      else if (outcome === "failed") counts.failed += 1;
    } catch (error) {
      log.error("support.staff_email_try_failed", error, { emailId: row.id });
    }
  }
  return { ...counts, abandoned: abandoned.count };
}

export async function runSupportStaffNoticeRound(
  now: Date = new Date(),
): Promise<{
  notices: number;
  sent: number;
  skipped: number;
  failed: number;
  abandoned: number;
}> {
  let notices = 0;
  const recipients = await mailRecipients();
  if (recipients.length > 0) {
    const candidates = await findCandidates(recipients, now);
    for (const candidate of candidates.slice(0, STAFF_NOTICES_PER_ROUND)) {
      if (await createNotice(candidate, now)) notices += 1;
    }
  }
  const mails = await sendDueStaffEmails(now);
  return { notices, ...mails };
}

export async function purgeSupportStaffNotices(
  now: Date = new Date(),
): Promise<{ emails: number; notices: number }> {
  const before = new Date(
    now.getTime() - STAFF_NOTICE_KEEP_DAYS * 24 * 60 * 60 * 1000,
  );
  let emails = 0;
  let notices = 0;
  for (let batch = 0; batch < PURGE_BATCHES_MAX; batch += 1) {
    const old = await db.supportStaffNotice.findMany({
      where: { createdAt: { lt: before } },
      orderBy: { createdAt: "asc" },
      take: PURGE_BATCH,
      select: { id: true },
    });
    if (old.length === 0) break;
    const ids = old.map((row) => row.id);
    const pending = await db.supportStaffEmail.findMany({
      where: { noticeId: { in: ids }, status: "QUEUED" },
      select: { noticeId: true },
    });
    const keep = new Set(pending.map((row) => row.noticeId));
    const done = ids.filter((id) => !keep.has(id));
    if (done.length === 0) break;
    emails += (
      await db.supportStaffEmail.deleteMany({
        where: { noticeId: { in: done } },
      })
    ).count;
    notices += (
      await db.supportStaffNotice.deleteMany({ where: { id: { in: done } } })
    ).count;
    if (old.length < PURGE_BATCH) break;
  }
  return { emails, notices };
}
