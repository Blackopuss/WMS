import "server-only";

import { z } from "zod";

import { newId } from "@/lib";
import { recordPlatformEvent } from "@/platform/audit";
import { notify, type NotifyTx } from "@/platform/notifications";
import {
  STAFF_ROLE_PERMISSIONS,
  assertStaffPermission,
  isStaffRole,
  requestTrace,
  staffMay,
  type StaffMember,
} from "@/platform/staff";
import {
  LOCKING_TRANSACTION,
  db,
  forOrganization,
  lockRows,
  platformAuditWriterOf,
} from "@/server";

import { SUPPORT_ANSWER_NOTICE } from "./notices";
import {
  CLOSED_MESSAGE,
  MESSAGES_PER_TICKET_MAX,
  MINUTES_MAX,
  NOTE_MAX,
  NOT_FOUND,
  TICKETS_PAGE_SIZE,
  TicketRejected,
  bodySchema,
  literal,
  oneLine,
  refuse,
  type TicketFailure,
} from "./shared";
import {
  NOTIFIED_STAFF_STATUSES,
  SUPPORT_TICKET_PRIORITY_SHORT,
  SUPPORT_TICKET_STATUSES,
  SUPPORT_TICKET_STATUS_LABELS,
  canDownloadAttachment,
  canTransition,
  formatTicketNumber,
  isSupportTicketPriority,
  isSupportTicketStatus,
  staffTargetsFrom,
  type SupportAttachmentScan,
  type SupportTicketCategory,
  type SupportTicketPriority,
  type SupportTicketStatus,
} from "./states";
import { isAtRisk, isBreached } from "./sla-rules";
import {
  SLA_SCAN_MAX,
  measureTickets,
  summarize,
  type TicketSlaSummary,
  type TicketSlaView,
} from "./sla";
import { namesOf } from "./tickets";

export type StaffTicketResult = { ok: true; repeated?: true } | TicketFailure;

const NO_PERMISSION = "No tienes permiso para atender tickets.";

const OPEN_STATUSES: SupportTicketStatus[] = [
  "OPEN",
  "IN_REVIEW",
  "IN_PROGRESS",
  "WAITING_CUSTOMER",
  "RESOLVED",
];

type CompanyTx = Parameters<
  Parameters<ReturnType<typeof forOrganization>["$transaction"]>[0]
>[0];

type LockedTicket = {
  id: string;
  organizationId: string;
  number: number;
  subject: string;
  status: SupportTicketStatus;
  priority: SupportTicketPriority;
  assignedStaffUserId: string | null;
  firstStaffResponseAt: Date | null;
};

async function onLockedTicket(
  viewerUserId: string,
  ticketId: string,
  operation: string,
  work: (
    tx: CompanyTx,
    ticket: LockedTicket,
    staff: StaffMember,
    trace: { correlationId: string; ip: string | null },
  ) => Promise<StaffTicketResult>,
): Promise<StaffTicketResult> {
  const id = String(ticketId ?? "").slice(0, 36);
  const found = await db.supportTicket.findUnique({
    where: { id },
    select: { organizationId: true },
  });
  const staff = await assertStaffPermission(
    viewerUserId,
    "console.ticket.manage",
    { organizationId: found?.organizationId ?? null, action: operation },
  );
  if (!staff) return { ok: false, formError: NO_PERMISSION };
  if (!found) return { ok: false, formError: NOT_FOUND };
  const trace = await requestTrace();
  try {
    return await forOrganization(found.organizationId).$transaction(
      async (tx) => {
        const [locked] = await lockRows(tx, "supportTicket", [id]);
        if (!locked) refuse(NOT_FOUND);
        const ticket = await tx.supportTicket.findFirstOrThrow({
          where: { id },
          select: {
            id: true,
            organizationId: true,
            number: true,
            subject: true,
            status: true,
            priority: true,
            assignedStaffUserId: true,
            firstStaffResponseAt: true,
          },
        });
        return work(tx, ticket, staff, trace);
      },
      LOCKING_TRANSACTION,
    );
  } catch (error) {
    if (error instanceof TicketRejected) return error.result;
    throw error;
  }
}

async function tellCompany(
  tx: CompanyTx,
  ticket: LockedTicket,
  staffUserId: string,
  text: string,
  key: string,
): Promise<void> {
  await notify(tx as unknown as NotifyTx, SUPPORT_ANSWER_NOTICE, {
    organizationId: ticket.organizationId,
    actorUserId: staffUserId,
    to: { permissions: ["platform.support_ticket.read"] },
    text,
    href: `/configuracion/soporte/${ticket.id}`,
    key,
  });
}

const replySchema = z.object({
  body: bodySchema,
  internal: z.boolean(),
});

export async function replyAsStaff(
  viewerUserId: string,
  ticketId: string,
  input: { body: unknown; internal: unknown },
): Promise<StaffTicketResult> {
  const parsed = replySchema.safeParse({
    body: String(input.body ?? ""),
    internal: input.internal === true,
  });
  if (!parsed.success) {
    return {
      ok: false,
      fieldErrors: { body: parsed.error.issues[0]!.message },
    };
  }
  const { body, internal } = parsed.data;
  return onLockedTicket(
    viewerUserId,
    ticketId,
    internal ? "ticket.internal_note" : "ticket.reply",
    async (tx, ticket, staff, trace) => {
      if (ticket.status === "CLOSED") refuse(CLOSED_MESSAGE);
      const messages = await tx.supportTicketMessage.count({
        where: { ticketId: ticket.id },
      });
      if (messages >= MESSAGES_PER_TICKET_MAX) {
        refuse("Este ticket ya tiene el máximo de mensajes.");
      }
      const messageId = newId();
      await tx.supportTicketMessage.create({
        data: {
          id: messageId,
          organizationId: ticket.organizationId,
          ticketId: ticket.id,
          authorUserId: staff.userId,
          side: "STAFF",
          internal,
          body,
        },
      });
      await tx.supportTicket.update({
        where: { id: ticket.id },
        data:
          !internal && ticket.firstStaffResponseAt === null
            ? { firstStaffResponseAt: new Date() }
            : { updatedAt: new Date() },
      });
      const numberText = formatTicketNumber(ticket.number);
      await recordPlatformEvent(platformAuditWriterOf(tx), {
        actorUserId: staff.userId,
        actorRole: staff.role,
        action: internal
          ? "console.ticket_internal_note"
          : "console.ticket_replied",
        outcome: "SUCCESS",
        organizationId: ticket.organizationId,
        target: { type: "support_ticket", id: ticket.id },
        correlationId: trace.correlationId,
        ipAddress: trace.ip,
        metadata: { ticket: numberText },
      });
      if (!internal) {
        await tellCompany(
          tx,
          ticket,
          staff.userId,
          `Soporte contestó tu ticket ${numberText}: ${ticket.subject}`,
          `support_ticket:${ticket.id}:message:${messageId}`,
        );
      }
      return { ok: true };
    },
  );
}

export async function changeTicketStatus(
  viewerUserId: string,
  ticketId: string,
  wanted: unknown,
): Promise<StaffTicketResult> {
  if (!isSupportTicketStatus(wanted)) {
    return { ok: false, fieldErrors: { status: "Elige un estado." } };
  }
  return onLockedTicket(
    viewerUserId,
    ticketId,
    "ticket.status",
    async (tx, ticket, staff, trace) => {
      if (ticket.status === wanted) return { ok: true, repeated: true };
      if (!canTransition("STAFF", ticket.status, wanted)) {
        refuse(
          ticket.status === "CLOSED"
            ? CLOSED_MESSAGE
            : `Un ticket ${SUPPORT_TICKET_STATUS_LABELS[ticket.status].toLowerCase()} no puede pasar a ${SUPPORT_TICKET_STATUS_LABELS[wanted].toLowerCase()}.`,
          "status",
        );
      }
      const now = new Date();
      await tx.supportTicket.update({
        where: { id: ticket.id },
        data:
          wanted === "RESOLVED"
            ? { status: wanted, resolvedAt: now }
            : wanted === "CLOSED"
              ? { status: wanted, closedAt: now }
              : { status: wanted, resolvedAt: null },
      });
      const numberText = formatTicketNumber(ticket.number);
      await recordPlatformEvent(platformAuditWriterOf(tx), {
        actorUserId: staff.userId,
        actorRole: staff.role,
        action: "console.ticket_status_changed",
        outcome: "SUCCESS",
        organizationId: ticket.organizationId,
        target: { type: "support_ticket", id: ticket.id },
        correlationId: trace.correlationId,
        ipAddress: trace.ip,
        metadata: {
          ticket: numberText,
          de: SUPPORT_TICKET_STATUS_LABELS[ticket.status],
          a: SUPPORT_TICKET_STATUS_LABELS[wanted],
        },
      });
      if (NOTIFIED_STAFF_STATUSES.includes(wanted)) {
        await tellCompany(
          tx,
          ticket,
          staff.userId,
          `Tu ticket ${numberText} quedó ${SUPPORT_TICKET_STATUS_LABELS[wanted].toLowerCase()}: ${ticket.subject}`,
          `support_ticket:${ticket.id}:status:${wanted}:${now.getTime()}`,
        );
      }
      return { ok: true };
    },
  );
}

export async function changeTicketPriority(
  viewerUserId: string,
  ticketId: string,
  wanted: unknown,
): Promise<StaffTicketResult> {
  if (!isSupportTicketPriority(wanted)) {
    return { ok: false, fieldErrors: { priority: "Elige una prioridad." } };
  }
  return onLockedTicket(
    viewerUserId,
    ticketId,
    "ticket.priority",
    async (tx, ticket, staff, trace) => {
      if (ticket.status === "CLOSED") refuse(CLOSED_MESSAGE, "priority");
      if (ticket.priority === wanted) return { ok: true, repeated: true };
      await tx.supportTicket.update({
        where: { id: ticket.id },
        data: { priority: wanted },
      });
      await recordPlatformEvent(platformAuditWriterOf(tx), {
        actorUserId: staff.userId,
        actorRole: staff.role,
        action: "console.ticket_priority_changed",
        outcome: "SUCCESS",
        organizationId: ticket.organizationId,
        target: { type: "support_ticket", id: ticket.id },
        correlationId: trace.correlationId,
        ipAddress: trace.ip,
        metadata: {
          ticket: formatTicketNumber(ticket.number),
          de: ticket.priority,
          a: wanted,
        },
      });
      return { ok: true };
    },
  );
}

export async function assignTicket(
  viewerUserId: string,
  ticketId: string,
  assigneeUserId: unknown,
): Promise<StaffTicketResult> {
  const wanted =
    typeof assigneeUserId === "string" && assigneeUserId !== ""
      ? assigneeUserId.slice(0, 36)
      : null;
  if (!(await staffMay(viewerUserId, "console.ticket.manage"))) {
    return onLockedTicket(viewerUserId, ticketId, "ticket.assign", async () =>
      refuse(NO_PERMISSION),
    );
  }
  if (wanted !== null && !(await staffMay(wanted, "console.ticket.manage"))) {
    return {
      ok: false,
      fieldErrors: {
        assignee:
          "Esa persona no atiende tickets. Elige a alguien de la lista.",
      },
    };
  }
  return onLockedTicket(
    viewerUserId,
    ticketId,
    "ticket.assign",
    async (tx, ticket, staff, trace) => {
      if (ticket.status === "CLOSED") refuse(CLOSED_MESSAGE, "assignee");
      if (ticket.assignedStaffUserId === wanted) {
        return { ok: true, repeated: true };
      }
      await tx.supportTicket.update({
        where: { id: ticket.id },
        data: { assignedStaffUserId: wanted },
      });
      const names = wanted ? await namesOf([wanted]) : new Map();
      await recordPlatformEvent(platformAuditWriterOf(tx), {
        actorUserId: staff.userId,
        actorRole: staff.role,
        action: "console.ticket_assigned",
        outcome: "SUCCESS",
        organizationId: ticket.organizationId,
        target: { type: "support_ticket", id: ticket.id },
        correlationId: trace.correlationId,
        ipAddress: trace.ip,
        metadata: {
          ticket: formatTicketNumber(ticket.number),
          asignadoA: wanted ? (names.get(wanted) ?? "Personal") : "Nadie",
        },
      });
      return { ok: true };
    },
  );
}

const timeSchema = z.object({
  minutes: z.coerce
    .number("Escribe los minutos con número.")
    .int("Escribe minutos enteros.")
    .min(1, "Registra al menos 1 minuto.")
    .max(MINUTES_MAX, "Registra hasta 1,440 minutos (un día) por vez."),
  note: z
    .string()
    .transform(oneLine)
    .pipe(
      z.string().max(NOTE_MAX, "La nota puede tener hasta 200 caracteres."),
    ),
});

export async function logTicketTime(
  viewerUserId: string,
  ticketId: string,
  input: { minutes: unknown; note: unknown },
): Promise<StaffTicketResult> {
  const raw = String(input.minutes ?? "").trim();
  const parsed = timeSchema.safeParse({
    minutes: /^\d{1,5}$/.test(raw) ? raw : "x",
    note: String(input.note ?? ""),
  });
  if (!parsed.success) {
    const fieldErrors: NonNullable<TicketFailure["fieldErrors"]> = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0] as "minutes" | "note";
      fieldErrors[field] ??= issue.message;
    }
    return { ok: false, fieldErrors };
  }
  return onLockedTicket(
    viewerUserId,
    ticketId,
    "ticket.time",
    async (tx, ticket, staff, trace) => {
      await tx.supportTicketTimeEntry.create({
        data: {
          id: newId(),
          organizationId: ticket.organizationId,
          ticketId: ticket.id,
          staffUserId: staff.userId,
          minutes: parsed.data.minutes,
          note: parsed.data.note,
        },
      });
      await recordPlatformEvent(platformAuditWriterOf(tx), {
        actorUserId: staff.userId,
        actorRole: staff.role,
        action: "console.ticket_time_logged",
        outcome: "SUCCESS",
        organizationId: ticket.organizationId,
        target: { type: "support_ticket", id: ticket.id },
        correlationId: trace.correlationId,
        ipAddress: trace.ip,
        metadata: {
          ticket: formatTicketNumber(ticket.number),
          minutos: parsed.data.minutes,
        },
      });
      return { ok: true };
    },
  );
}

export type StaffTicketFilter = "open" | SupportTicketStatus | "all";

export type StaffTicketRow = {
  id: string;
  numberText: string;
  subject: string;
  priority: SupportTicketPriority;
  status: SupportTicketStatus;
  organizationId: string;
  companyName: string;
  assigneeName: string | null;
  createdAt: Date;
  updatedAt: Date;
  sla: TicketSlaSummary | null;
};

export type StaffSlaFilter = "breached";

const SLA_TICKET_SELECT = {
  id: true,
  number: true,
  subject: true,
  priority: true,
  status: true,
  organizationId: true,
  assignedStaffUserId: true,
  createdAt: true,
  updatedAt: true,
  firstStaffResponseAt: true,
  closedAt: true,
  organization: { select: { name: true } },
} as const;

export async function listTicketsForStaff(
  viewerUserId: string,
  options: {
    filter?: StaffTicketFilter;
    priority?: SupportTicketPriority | null;
    company?: string;
    page?: number;
    sla?: StaffSlaFilter | null;
  } = {},
): Promise<{
  rows: StaffTicketRow[];
  total: number;
  page: number;
  pages: number;
  seesSla: boolean;
  truncated: boolean;
}> {
  if (!(await assertStaffPermission(viewerUserId, "console.ticket.read"))) {
    return {
      rows: [],
      total: 0,
      page: 1,
      pages: 1,
      seesSla: false,
      truncated: false,
    };
  }
  const seesSla = await staffMay(viewerUserId, "console.sla.read");
  const onlyBreached = seesSla && options.sla === "breached";
  const filter = options.filter ?? "open";
  const company = oneLine(options.company ?? "").slice(0, 120);
  const where = {
    ...(filter === "open"
      ? { status: { in: OPEN_STATUSES } }
      : filter === "all"
        ? {}
        : { status: filter }),
    ...(options.priority ? { priority: options.priority } : {}),
    ...(company
      ? { organization: { name: { contains: literal(company) } } }
      : {}),
  };
  const requested = Math.floor(Number(options.page ?? 1));
  const pick = (pages: number) =>
    Math.min(Math.max(1, Number.isFinite(requested) ? requested : 1), pages);
  const order = [
    { priority: "asc" as const },
    { createdAt: "asc" as const },
    { id: "asc" as const },
  ];
  let total: number;
  let page: number;
  let pages: number;
  let truncated = false;
  let rows: Awaited<
    ReturnType<
      typeof db.supportTicket.findMany<{ select: typeof SLA_TICKET_SELECT }>
    >
  >;
  let measured: Map<string, TicketSlaView | null>;
  if (onlyBreached) {
    const candidates =
      filter === "CLOSED"
        ? []
        : await db.supportTicket.findMany({
            where: {
              ...where,
              ...(filter === "open" || filter === "all"
                ? { status: { in: OPEN_STATUSES } }
                : {}),
            },
            orderBy: order,
            take: SLA_SCAN_MAX + 1,
            select: SLA_TICKET_SELECT,
          });
    truncated = candidates.length > SLA_SCAN_MAX;
    const scanned = candidates.slice(0, SLA_SCAN_MAX);
    measured = await measureTickets(scanned);
    const breached = scanned.filter((row) => {
      const sla = measured.get(row.id);
      return sla && !sla.unavailable ? isBreached(sla) : false;
    });
    total = breached.length;
    pages = Math.max(1, Math.ceil(total / TICKETS_PAGE_SIZE));
    page = pick(pages);
    rows = breached.slice(
      (page - 1) * TICKETS_PAGE_SIZE,
      page * TICKETS_PAGE_SIZE,
    );
  } else {
    total = await db.supportTicket.count({ where });
    pages = Math.max(1, Math.ceil(total / TICKETS_PAGE_SIZE));
    page = pick(pages);
    rows = await db.supportTicket.findMany({
      where,
      orderBy: order,
      skip: (page - 1) * TICKETS_PAGE_SIZE,
      take: TICKETS_PAGE_SIZE,
      select: SLA_TICKET_SELECT,
    });
    measured = seesSla ? await measureTickets(rows) : new Map();
  }
  const names = await namesOf(
    rows.flatMap((row) =>
      row.assignedStaffUserId ? [row.assignedStaffUserId] : [],
    ),
  );
  return {
    total,
    page,
    pages,
    seesSla,
    truncated,
    rows: rows.map((row) => ({
      id: row.id,
      numberText: formatTicketNumber(row.number),
      subject: row.subject,
      priority: row.priority,
      status: row.status,
      organizationId: row.organizationId,
      companyName: row.organization.name,
      assigneeName: row.assignedStaffUserId
        ? (names.get(row.assignedStaffUserId) ?? "Personal")
        : null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      sla: seesSla ? summarize(measured.get(row.id) ?? null) : null,
    })),
  };
}

export async function countSlaAlerts(
  viewerUserId: string,
): Promise<{ breached: number; atRisk: number; truncated: boolean } | null> {
  if (!(await assertStaffPermission(viewerUserId, "console.ticket.read"))) {
    return null;
  }
  if (!(await staffMay(viewerUserId, "console.sla.read"))) return null;
  const candidates = await db.supportTicket.findMany({
    where: { status: { in: OPEN_STATUSES } },
    orderBy: [{ priority: "asc" }, { createdAt: "asc" }, { id: "asc" }],
    take: SLA_SCAN_MAX + 1,
    select: {
      id: true,
      organizationId: true,
      priority: true,
      status: true,
      createdAt: true,
      firstStaffResponseAt: true,
      closedAt: true,
    },
  });
  const scanned = candidates.slice(0, SLA_SCAN_MAX);
  const measured = await measureTickets(scanned);
  let breached = 0;
  let atRisk = 0;
  for (const ticket of scanned) {
    const sla = measured.get(ticket.id);
    if (!sla || sla.unavailable) continue;
    if (isBreached(sla)) breached += 1;
    else if (isAtRisk(sla)) atRisk += 1;
  }
  return {
    breached,
    atRisk,
    truncated: candidates.length > SLA_SCAN_MAX,
  };
}

export async function countOpenTicketsByPriority(
  viewerUserId: string,
): Promise<Record<SupportTicketPriority, number> | null> {
  if (!(await assertStaffPermission(viewerUserId, "console.ticket.read"))) {
    return null;
  }
  const groups = await db.supportTicket.groupBy({
    by: ["priority"],
    where: { status: { in: OPEN_STATUSES } },
    _count: { _all: true },
  });
  const counts: Record<SupportTicketPriority, number> = {
    P1: 0,
    P2: 0,
    P3: 0,
    P4: 0,
  };
  for (const group of groups) counts[group.priority] = group._count._all;
  return counts;
}

export type ReporterStanding = "owner" | "admin" | "gone";

export const REPORTER_STANDING_LABELS: Record<ReporterStanding, string> = {
  owner: "Titular",
  admin: "Administración",
  gone: "Ya no tiene acceso a la empresa",
};

export type StaffTicketMessage = {
  id: string;
  side: "CLIENT" | "STAFF";
  internal: boolean;
  authorName: string;
  body: string;
  createdAt: Date;
  attachments: {
    id: string;
    name: string;
    size: number;
    scanStatus: SupportAttachmentScan;
    downloadable: boolean;
  }[];
};

export type StaffTicketDetail = {
  id: string;
  numberText: string;
  subject: string;
  category: SupportTicketCategory;
  priority: SupportTicketPriority;
  status: SupportTicketStatus;
  createdAt: Date;
  updatedAt: Date;
  firstStaffResponseAt: Date | null;
  resolvedAt: Date | null;
  closedAt: Date | null;
  company: { id: string; name: string };
  reporter: { name: string; standing: ReporterStanding };
  assignee: { userId: string; name: string } | null;
  messages: StaffTicketMessage[];
  time: {
    id: string;
    staffName: string;
    minutes: number;
    note: string;
    createdAt: Date;
  }[];
  totalMinutes: number;
  statusTargets: SupportTicketStatus[];
  sla: TicketSlaView | null;
  seesSla: boolean;
};

export async function getTicketForStaff(
  viewerUserId: string,
  ticketId: string,
): Promise<StaffTicketDetail | null> {
  const id = String(ticketId ?? "").slice(0, 36);
  const found = await db.supportTicket.findUnique({
    where: { id },
    select: { organizationId: true },
  });
  if (
    !(await assertStaffPermission(viewerUserId, "console.ticket.read", {
      organizationId: found?.organizationId ?? null,
      action: "ticket.read",
    }))
  ) {
    return null;
  }
  if (!found) return null;
  const client = forOrganization(found.organizationId);
  const ticket = await client.supportTicket.findFirst({
    where: { id },
    select: {
      id: true,
      number: true,
      subject: true,
      category: true,
      priority: true,
      status: true,
      createdAt: true,
      updatedAt: true,
      firstStaffResponseAt: true,
      resolvedAt: true,
      closedAt: true,
      createdByUserId: true,
      assignedStaffUserId: true,
      organization: { select: { id: true, name: true, ownerUserId: true } },
    },
  });
  if (!ticket) return null;
  const [messages, time, membership] = await Promise.all([
    client.supportTicketMessage.findMany({
      where: { ticketId: id },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: MESSAGES_PER_TICKET_MAX,
      select: {
        id: true,
        side: true,
        internal: true,
        authorUserId: true,
        body: true,
        createdAt: true,
        attachments: {
          orderBy: { id: "asc" },
          select: {
            id: true,
            scanStatus: true,
            file: { select: { name: true, size: true } },
          },
        },
      },
    }),
    client.supportTicketTimeEntry.findMany({
      where: { ticketId: id },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: 500,
      select: {
        id: true,
        staffUserId: true,
        minutes: true,
        note: true,
        createdAt: true,
      },
    }),
    client.membership.findFirst({
      where: { userId: ticket.createdByUserId, status: "ACTIVE" },
      select: { roles: { select: { role: true } } },
    }),
  ]);
  const seesSla = await staffMay(viewerUserId, "console.sla.read");
  const measured = seesSla
    ? await measureTickets([
        { ...ticket, organizationId: found.organizationId },
      ])
    : new Map<string, TicketSlaView | null>();
  const names = await namesOf([
    ticket.createdByUserId,
    ...(ticket.assignedStaffUserId ? [ticket.assignedStaffUserId] : []),
    ...messages.map((message) => message.authorUserId),
    ...time.map((entry) => entry.staffUserId),
  ]);
  const nameOf = (userId: string) => names.get(userId) ?? "Cuenta sin nombre";
  const standing: ReporterStanding = !membership
    ? "gone"
    : ticket.organization.ownerUserId === ticket.createdByUserId
      ? "owner"
      : membership.roles.some((row) => row.role === "administrator")
        ? "admin"
        : "gone";
  return {
    id: ticket.id,
    numberText: formatTicketNumber(ticket.number),
    subject: ticket.subject,
    category: ticket.category,
    priority: ticket.priority,
    status: ticket.status,
    createdAt: ticket.createdAt,
    updatedAt: ticket.updatedAt,
    firstStaffResponseAt: ticket.firstStaffResponseAt,
    resolvedAt: ticket.resolvedAt,
    closedAt: ticket.closedAt,
    company: { id: ticket.organization.id, name: ticket.organization.name },
    reporter: { name: nameOf(ticket.createdByUserId), standing },
    assignee: ticket.assignedStaffUserId
      ? {
          userId: ticket.assignedStaffUserId,
          name: nameOf(ticket.assignedStaffUserId),
        }
      : null,
    messages: messages.map((message) => ({
      id: message.id,
      side: message.side,
      internal: message.internal,
      authorName: nameOf(message.authorUserId),
      body: message.body,
      createdAt: message.createdAt,
      attachments: message.attachments.map((attachment) => ({
        id: attachment.id,
        name: attachment.file.name,
        size: attachment.file.size,
        scanStatus: attachment.scanStatus,
        downloadable: canDownloadAttachment(attachment.scanStatus),
      })),
    })),
    time: time.map((entry) => ({
      id: entry.id,
      staffName: nameOf(entry.staffUserId),
      minutes: entry.minutes,
      note: entry.note,
      createdAt: entry.createdAt,
    })),
    totalMinutes: time.reduce((sum, entry) => sum + entry.minutes, 0),
    statusTargets: staffTargetsFrom(ticket.status),
    sla: measured.get(ticket.id) ?? null,
    seesSla,
  };
}

export async function listTicketAssignees(
  viewerUserId: string,
): Promise<{ userId: string; name: string }[]> {
  if (!(await assertStaffPermission(viewerUserId, "console.ticket.read"))) {
    return [];
  }
  const roles = Object.entries(STAFF_ROLE_PERMISSIONS)
    .filter(([, permissions]) => permissions.includes("console.ticket.manage"))
    .map(([role]) => role)
    .filter(isStaffRole);
  const rows = await db.platformStaff.findMany({
    where: { disabledAt: null, role: { in: roles } },
    orderBy: { userId: "asc" },
    take: 200,
    select: { userId: true, user: { select: { name: true } } },
  });
  return rows
    .map((row) => ({ userId: row.userId, name: row.user.name }))
    .sort((a, b) => a.name.localeCompare(b.name, "es-MX"));
}

export const STAFF_TICKET_FILTERS: { id: StaffTicketFilter; name: string }[] = [
  { id: "open", name: "Sin cerrar" },
  ...SUPPORT_TICKET_STATUSES.map((status) => ({
    id: status,
    name: SUPPORT_TICKET_STATUS_LABELS[status],
  })),
  { id: "all", name: "Todos" },
];

export const STAFF_PRIORITY_FILTERS = (
  Object.keys(SUPPORT_TICKET_PRIORITY_SHORT) as SupportTicketPriority[]
).map((priority) => ({
  id: priority,
  name: SUPPORT_TICKET_PRIORITY_SHORT[priority],
}));

export function isStaffTicketFilter(
  value: unknown,
): value is StaffTicketFilter {
  return value === "open" || value === "all" || isSupportTicketStatus(value);
}

export type TicketNumberQuery = {
  exact: number | null;
  ranges: readonly { from: number; to: number }[];
  any: boolean;
  complete: boolean;
};

export type StaffTicketSearchRow = {
  id: string;
  title: string;
  detail: string;
  href: string;
  exact: boolean;
};

const TICKET_SEARCH_TAKE_MAX = 21;
const TICKET_RANGES_MAX = 10;
export const TICKET_SUBJECT_MIN = 3;

const ticketSearchSelect = {
  id: true,
  number: true,
  subject: true,
  status: true,
  organization: { select: { name: true } },
} as const;

function ticketSearchRow(
  row: {
    id: string;
    number: number;
    subject: string;
    status: SupportTicketStatus;
    organization: { name: string };
  },
  exact: boolean,
): StaffTicketSearchRow {
  return {
    id: row.id,
    title: `${formatTicketNumber(row.number)} · ${row.subject}`,
    detail: `${row.organization.name} · ${SUPPORT_TICKET_STATUS_LABELS[row.status]}`,
    href: `/interno/soporte/${row.id.replace(/[^0-9a-f-]/gi, "").slice(0, 36)}`,
    exact,
  };
}

const wholeNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0;

export async function searchTicketsForStaff(
  viewerUserId: string,
  query: { words: readonly string[]; number: TicketNumberQuery | null },
  take: number,
): Promise<StaffTicketSearchRow[]> {
  if (
    !(await assertStaffPermission(viewerUserId, "console.ticket.read", {
      action: "console.search",
    }))
  ) {
    return [];
  }
  const limit = Math.min(Math.max(1, Math.floor(take)), TICKET_SEARCH_TAKE_MAX);
  const order = [{ createdAt: "desc" as const }, { id: "desc" as const }];
  const asked = query.number;
  if (asked) {
    const exact = wholeNumber(asked.exact) ? asked.exact : null;
    const ranges = asked.ranges
      .slice(0, TICKET_RANGES_MAX)
      .filter(
        (range) =>
          wholeNumber(range.from) &&
          wholeNumber(range.to) &&
          range.from <= range.to,
      );
    const exactRows =
      exact === null
        ? []
        : await db.supportTicket.findMany({
            where: { number: exact },
            orderBy: order,
            take: limit,
            select: ticketSearchSelect,
          });
    const left = limit - exactRows.length;
    const rangeRows =
      left <= 0 || (!asked.any && ranges.length === 0)
        ? []
        : await db.supportTicket.findMany({
            where: {
              ...(exact === null ? {} : { number: { not: exact } }),
              ...(asked.any
                ? {}
                : {
                    OR: ranges.map((range) => ({
                      number: { gte: range.from, lte: range.to },
                    })),
                  }),
            },
            orderBy: order,
            take: left,
            select: ticketSearchSelect,
          });
    return [
      ...exactRows.map((row) => ticketSearchRow(row, asked.complete === true)),
      ...rangeRows.map((row) => ticketSearchRow(row, false)),
    ];
  }
  const words = query.words
    .slice(0, 6)
    .map((word) => oneLine(String(word)).slice(0, 100))
    .filter(Boolean);
  if (words.join(" ").length < TICKET_SUBJECT_MIN) return [];
  const rows = await db.supportTicket.findMany({
    where: {
      AND: words.map((word) => ({ subject: { contains: literal(word) } })),
    },
    orderBy: order,
    take: limit,
    select: ticketSearchSelect,
  });
  return rows.map((row) => ticketSearchRow(row, false));
}
