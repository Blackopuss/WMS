import "server-only";

import { z } from "zod";

import { newId } from "@/lib";
import { recordAuditEvent } from "@/platform/audit";
import { assertAllowed, isAllowed } from "@/platform/authorization";
import { LOCKING_TRANSACTION, db, forOrganization, lockRows } from "@/server";

import {
  BODY_MAX,
  CLOSED_MESSAGE,
  MESSAGES_PER_TICKET_MAX,
  NOT_FOUND,
  OPEN_TICKETS_MAX,
  SUPPORT_STAFF_NAME,
  TICKETS_PAGE_SIZE,
  TicketRejected,
  bodySchema,
  checkAttachments,
  discardAttachments,
  isNumberClash,
  refuse,
  storeAttachments,
  subjectSchema,
  type SupportActor,
  type TicketFailure,
  type UploadedImage,
} from "./shared";
import {
  SUPPORT_TICKET_CATEGORIES,
  SUPPORT_TICKET_PRIORITIES,
  canDownloadAttachment,
  canTransition,
  formatTicketNumber,
  isOpenTicketStatus,
  statusAfterClientReply,
  type SupportAttachmentScan,
  type SupportTicketCategory,
  type SupportTicketPriority,
  type SupportTicketStatus,
} from "./states";

export type TicketResult =
  | { ok: true; ticketId: string; numberText: string; repeated?: true }
  | TicketFailure;

const OPEN_STATUSES = [
  "OPEN",
  "IN_REVIEW",
  "IN_PROGRESS",
  "WAITING_CUSTOMER",
  "RESOLVED",
] as const;

const newTicketSchema = z.object({
  subject: subjectSchema,
  category: z.enum(SUPPORT_TICKET_CATEGORIES, "Elige de qué se trata."),
  priority: z.enum(SUPPORT_TICKET_PRIORITIES, "Elige qué tan urgente es."),
  body: bodySchema,
});

export async function createSupportTicket(
  actor: SupportActor,
  input: {
    subject: unknown;
    category: unknown;
    priority: unknown;
    body: unknown;
  },
  attachments: readonly UploadedImage[] = [],
): Promise<TicketResult> {
  const { organizationId, userId } = actor;
  await assertAllowed(organizationId, userId, "platform.support_ticket.create");
  const parsed = newTicketSchema.safeParse({
    subject: String(input.subject ?? ""),
    category: input.category,
    priority: input.priority,
    body: String(input.body ?? ""),
  });
  const attachmentProblem = checkAttachments(attachments);
  if (!parsed.success || attachmentProblem) {
    const fieldErrors: NonNullable<TicketFailure["fieldErrors"]> = {};
    for (const issue of parsed.success ? [] : parsed.error.issues) {
      const field = issue.path[0] as
        "subject" | "category" | "priority" | "body";
      fieldErrors[field] ??= issue.message;
    }
    if (attachmentProblem) fieldErrors.attachments = attachmentProblem;
    return { ok: false, fieldErrors };
  }
  const client = forOrganization(organizationId);
  if (
    (await client.supportTicket.count({
      where: { status: { in: [...OPEN_STATUSES] } },
    })) >= OPEN_TICKETS_MAX
  ) {
    return { ok: false, formError: tooManyOpen() };
  }
  const stored = await storeAttachments(actor, attachments);
  if (!stored.ok) {
    return { ok: false, fieldErrors: { attachments: stored.error } };
  }
  try {
    for (let attempt = 0; ; attempt++) {
      try {
        return await client.$transaction(async (tx) => {
          const open = await tx.supportTicket.count({
            where: { status: { in: [...OPEN_STATUSES] } },
          });
          if (open >= OPEN_TICKETS_MAX) refuse(tooManyOpen());
          const last = await tx.supportTicket.findFirst({
            orderBy: { number: "desc" },
            select: { number: true },
          });
          const number = (last?.number ?? 0) + 1;
          const ticketId = newId();
          const messageId = newId();
          await tx.supportTicket.create({
            data: {
              id: ticketId,
              organizationId,
              number,
              subject: parsed.data.subject,
              category: parsed.data.category,
              priority: parsed.data.priority,
              createdByUserId: userId,
            },
          });
          await tx.supportTicketMessage.create({
            data: {
              id: messageId,
              organizationId,
              ticketId,
              authorUserId: userId,
              side: "CLIENT",
              body: parsed.data.body,
            },
          });
          await linkAttachments(tx, organizationId, {
            ticketId,
            messageId,
            fileIds: stored.fileIds,
            userId,
          });
          const numberText = formatTicketNumber(number);
          await recordAuditEvent(tx, {
            organizationId,
            actorUserId: userId,
            action: "support_ticket.created",
            target: { type: "support_ticket", id: ticketId },
            metadata: {
              ticket: numberText,
              prioridad: parsed.data.priority,
              ...(stored.fileIds.length > 0
                ? { adjuntos: stored.fileIds.length }
                : {}),
            },
          });
          return { ok: true as const, ticketId, numberText };
        }, LOCKING_TRANSACTION);
      } catch (error) {
        if (isNumberClash(error) && attempt < 4) continue;
        throw error;
      }
    }
  } catch (error) {
    await discardAttachments(actor, stored.fileIds);
    if (error instanceof TicketRejected) return error.result;
    throw error;
  }
}

function tooManyOpen(): string {
  return `Tu empresa tiene ${OPEN_TICKETS_MAX} tickets sin cerrar. Cierra los que ya no necesites para abrir otro.`;
}

type LinkTx = {
  storedFile: {
    findMany(args: {
      where: {
        id: { in: string[] };
        purpose: string;
        createdByUserId: string;
        deletedAt: null;
      };
      select: { id: true };
    }): PromiseLike<{ id: string }[]>;
  };
  supportTicketAttachment: {
    createMany(args: {
      data: {
        id: string;
        organizationId: string;
        ticketId: string;
        messageId: string;
        fileId: string;
      }[];
    }): PromiseLike<unknown>;
  };
};

export async function linkAttachments(
  tx: LinkTx,
  organizationId: string,
  input: {
    ticketId: string;
    messageId: string;
    fileIds: readonly string[];
    userId: string;
  },
): Promise<void> {
  if (input.fileIds.length === 0) return;
  const files = await tx.storedFile.findMany({
    where: {
      id: { in: [...input.fileIds] },
      purpose: "support_attachment",
      createdByUserId: input.userId,
      deletedAt: null,
    },
    select: { id: true },
  });
  if (files.length !== input.fileIds.length) {
    refuse(
      "No se pudieron guardar las imágenes. Intenta de nuevo.",
      "attachments",
    );
  }
  await tx.supportTicketAttachment.createMany({
    data: input.fileIds.map((fileId) => ({
      id: newId(),
      organizationId,
      ticketId: input.ticketId,
      messageId: input.messageId,
      fileId,
    })),
  });
}

export async function replyToSupportTicket(
  actor: SupportActor,
  ticketId: string,
  input: { body: unknown },
  attachments: readonly UploadedImage[] = [],
): Promise<TicketResult> {
  const { organizationId, userId } = actor;
  await assertAllowed(organizationId, userId, "platform.support_ticket.create");
  const body = bodySchema.safeParse(String(input.body ?? ""));
  const attachmentProblem = checkAttachments(attachments);
  if (!body.success || attachmentProblem) {
    return {
      ok: false,
      fieldErrors: {
        ...(body.success ? {} : { body: body.error.issues[0]!.message }),
        ...(attachmentProblem ? { attachments: attachmentProblem } : {}),
      },
    };
  }
  const client = forOrganization(organizationId);
  const id = String(ticketId ?? "").slice(0, 36);
  const known = await client.supportTicket.findFirst({
    where: { id },
    select: { status: true },
  });
  if (!known) return { ok: false, formError: NOT_FOUND };
  if (known.status === "CLOSED")
    return { ok: false, formError: CLOSED_MESSAGE };
  const stored = await storeAttachments(actor, attachments);
  if (!stored.ok) {
    return { ok: false, fieldErrors: { attachments: stored.error } };
  }
  try {
    return await client.$transaction(async (tx) => {
      const [locked] = await lockRows(tx, "supportTicket", [id]);
      if (!locked) refuse(NOT_FOUND);
      const ticket = await tx.supportTicket.findFirstOrThrow({
        where: { id },
        select: { number: true, status: true },
      });
      if (ticket.status === "CLOSED") refuse(CLOSED_MESSAGE);
      const messages = await tx.supportTicketMessage.count({
        where: { ticketId: id, internal: false },
      });
      if (messages >= MESSAGES_PER_TICKET_MAX) {
        refuse(
          "Este ticket ya tiene demasiados mensajes. Ciérralo y abre uno nuevo si hace falta.",
        );
      }
      const messageId = newId();
      await tx.supportTicketMessage.create({
        data: {
          id: messageId,
          organizationId,
          ticketId: id,
          authorUserId: userId,
          side: "CLIENT",
          body: body.data,
        },
      });
      await linkAttachments(tx, organizationId, {
        ticketId: id,
        messageId,
        fileIds: stored.fileIds,
        userId,
      });
      const from = ticket.status as SupportTicketStatus;
      const to = statusAfterClientReply(from);
      await tx.supportTicket.update({
        where: { id },
        data:
          to !== from
            ? { status: to, resolvedAt: null }
            : { updatedAt: new Date() },
      });
      const numberText = formatTicketNumber(ticket.number);
      await recordAuditEvent(tx, {
        organizationId,
        actorUserId: userId,
        action: "support_ticket.replied",
        target: { type: "support_ticket", id },
        metadata: {
          ticket: numberText,
          ...(to !== from ? { reabierto: from === "RESOLVED" } : {}),
          ...(stored.fileIds.length > 0
            ? { adjuntos: stored.fileIds.length }
            : {}),
        },
      });
      return { ok: true as const, ticketId: id, numberText };
    }, LOCKING_TRANSACTION);
  } catch (error) {
    await discardAttachments(actor, stored.fileIds);
    if (error instanceof TicketRejected) return error.result;
    throw error;
  }
}

export async function closeSupportTicket(
  actor: SupportActor,
  ticketId: string,
): Promise<TicketResult> {
  return changeOwnTicket(actor, ticketId, "CLOSED");
}

export async function reopenSupportTicket(
  actor: SupportActor,
  ticketId: string,
): Promise<TicketResult> {
  return changeOwnTicket(actor, ticketId, "IN_PROGRESS");
}

async function changeOwnTicket(
  actor: SupportActor,
  ticketId: string,
  to: "CLOSED" | "IN_PROGRESS",
): Promise<TicketResult> {
  const { organizationId, userId } = actor;
  await assertAllowed(organizationId, userId, "platform.support_ticket.create");
  const id = String(ticketId ?? "").slice(0, 36);
  try {
    return await forOrganization(organizationId).$transaction(async (tx) => {
      const [locked] = await lockRows(tx, "supportTicket", [id]);
      if (!locked) refuse(NOT_FOUND);
      const ticket = await tx.supportTicket.findFirstOrThrow({
        where: { id },
        select: { number: true, status: true },
      });
      const numberText = formatTicketNumber(ticket.number);
      const from = ticket.status as SupportTicketStatus;
      if (to === "CLOSED" && from === "CLOSED") {
        return {
          ok: true as const,
          ticketId: id,
          numberText,
          repeated: true as const,
        };
      }
      if (to === "IN_PROGRESS" && from !== "RESOLVED") {
        refuse(
          from === "CLOSED"
            ? CLOSED_MESSAGE
            : "Solo se reabre un ticket que quedó resuelto.",
        );
      }
      if (!canTransition("CLIENT", from, to)) refuse(CLOSED_MESSAGE);
      const now = new Date();
      await tx.supportTicket.update({
        where: { id },
        data:
          to === "CLOSED"
            ? { status: "CLOSED", closedAt: now }
            : { status: "IN_PROGRESS", resolvedAt: null },
      });
      await recordAuditEvent(tx, {
        organizationId,
        actorUserId: userId,
        action:
          to === "CLOSED" ? "support_ticket.closed" : "support_ticket.reopened",
        target: { type: "support_ticket", id },
        metadata: { ticket: numberText },
      });
      return { ok: true as const, ticketId: id, numberText };
    }, LOCKING_TRANSACTION);
  } catch (error) {
    if (error instanceof TicketRejected) return error.result;
    throw error;
  }
}

export type ClientTicketRow = {
  id: string;
  numberText: string;
  subject: string;
  category: SupportTicketCategory;
  priority: SupportTicketPriority;
  status: SupportTicketStatus;
  createdAt: Date;
  updatedAt: Date;
};

function visibleUpdateAt(
  ticket: { createdAt: Date; resolvedAt: Date | null; closedAt: Date | null },
  lastMessageAt: Date | undefined,
): Date {
  return [ticket.createdAt, ticket.resolvedAt, ticket.closedAt, lastMessageAt]
    .filter((value): value is Date => value instanceof Date)
    .reduce((latest, value) => (value > latest ? value : latest));
}

async function lastVisibleMessageAt(
  client: ReturnType<typeof forOrganization>,
  ticketIds: string[],
): Promise<Map<string, Date>> {
  if (ticketIds.length === 0) return new Map();
  const groups = await client.supportTicketMessage.groupBy({
    by: ["ticketId"],
    where: { ticketId: { in: ticketIds }, internal: false },
    _max: { createdAt: true },
  });
  return new Map(
    groups
      .filter((group) => group._max.createdAt !== null)
      .map((group) => [group.ticketId, group._max.createdAt as Date]),
  );
}

export type ClientTicketView = "open" | "closed";

export async function listCompanyTickets(
  actor: SupportActor,
  options: { view?: ClientTicketView; page?: number } = {},
): Promise<{
  rows: ClientTicketRow[];
  total: number;
  page: number;
  pages: number;
}> {
  await assertAllowed(
    actor.organizationId,
    actor.userId,
    "platform.support_ticket.read",
  );
  const client = forOrganization(actor.organizationId);
  const where =
    options.view === "closed"
      ? { status: "CLOSED" as const }
      : { status: { in: [...OPEN_STATUSES] } };
  const total = await client.supportTicket.count({ where });
  const pages = Math.max(1, Math.ceil(total / TICKETS_PAGE_SIZE));
  const requested = Math.floor(Number(options.page ?? 1));
  const page = Math.min(
    Math.max(1, Number.isFinite(requested) ? requested : 1),
    pages,
  );
  const rows = await client.supportTicket.findMany({
    where,
    orderBy: [{ number: "desc" }, { id: "desc" }],
    skip: (page - 1) * TICKETS_PAGE_SIZE,
    take: TICKETS_PAGE_SIZE,
    select: {
      id: true,
      number: true,
      subject: true,
      category: true,
      priority: true,
      status: true,
      createdAt: true,
      resolvedAt: true,
      closedAt: true,
    },
  });
  const lastVisible = await lastVisibleMessageAt(
    client,
    rows.map((row) => row.id),
  );
  return {
    total,
    page,
    pages,
    rows: rows.map((row) => ({
      id: row.id,
      numberText: formatTicketNumber(row.number),
      subject: row.subject,
      category: row.category,
      priority: row.priority,
      status: row.status,
      createdAt: row.createdAt,
      updatedAt: visibleUpdateAt(row, lastVisible.get(row.id)),
    })),
  };
}

export type ClientAttachment = {
  id: string;
  name: string;
  size: number;
  scanStatus: SupportAttachmentScan;
  downloadable: boolean;
};

export type ClientTicketMessage = {
  id: string;
  side: "CLIENT" | "STAFF";
  authorName: string;
  body: string;
  createdAt: Date;
  attachments: ClientAttachment[];
};

export type ClientTicketDetail = ClientTicketRow & {
  reporterName: string;
  canReply: boolean;
  canClose: boolean;
  canReopen: boolean;
  messages: ClientTicketMessage[];
};

export async function getCompanyTicket(
  actor: SupportActor,
  ticketId: string,
): Promise<ClientTicketDetail | null> {
  await assertAllowed(
    actor.organizationId,
    actor.userId,
    "platform.support_ticket.read",
  );
  const client = forOrganization(actor.organizationId);
  const id = String(ticketId ?? "").slice(0, 36);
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
      resolvedAt: true,
      closedAt: true,
      createdByUserId: true,
    },
  });
  if (!ticket) return null;
  const messages = await client.supportTicketMessage.findMany({
    where: { ticketId: id, internal: false },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: MESSAGES_PER_TICKET_MAX,
    select: {
      id: true,
      side: true,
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
  });
  const names = await namesOf([
    ticket.createdByUserId,
    ...messages
      .filter((message) => message.side === "CLIENT")
      .map((message) => message.authorUserId),
  ]);
  const status = ticket.status;
  const canWrite = await canWriteTickets(actor);
  return {
    id: ticket.id,
    numberText: formatTicketNumber(ticket.number),
    subject: ticket.subject,
    category: ticket.category,
    priority: ticket.priority,
    status,
    createdAt: ticket.createdAt,
    updatedAt: visibleUpdateAt(ticket, messages.at(-1)?.createdAt),
    reporterName: names.get(ticket.createdByUserId) ?? "Cuenta sin nombre",
    canReply: canWrite && isOpenTicketStatus(status),
    canClose: canWrite && canTransition("CLIENT", status, "CLOSED"),
    canReopen: canWrite && status === "RESOLVED",
    messages: messages.map((message) => ({
      id: message.id,
      side: message.side,
      authorName:
        message.side === "STAFF"
          ? SUPPORT_STAFF_NAME
          : (names.get(message.authorUserId) ?? "Cuenta sin nombre"),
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
  };
}

function canWriteTickets(actor: SupportActor): Promise<boolean> {
  return isAllowed(
    actor.organizationId,
    actor.userId,
    "platform.support_ticket.create",
  );
}

export async function namesOf(
  userIds: readonly string[],
): Promise<Map<string, string>> {
  const ids = [...new Set(userIds)];
  if (ids.length === 0) return new Map();
  const users = await db.user.findMany({
    where: { id: { in: ids } },
    select: { id: true, name: true },
  });
  return new Map(users.map((user) => [user.id, user.name]));
}

export const SUPPORT_BODY_MAX = BODY_MAX;
