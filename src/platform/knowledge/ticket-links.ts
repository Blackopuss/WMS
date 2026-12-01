import "server-only";

import { newId } from "@/lib";
import { recordPlatformEvent } from "@/platform/audit";
import {
  assertStaffPermission,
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

import { namesOf } from "./articles";
import type { KbStatus } from "./rules";

export type TicketLinkResult =
  { ok: true; repeated?: true } | { ok: false; formError: string };

const TICKET_NOT_FOUND = "Este ticket no existe.";
const ARTICLE_NOT_FOUND = "Ese artículo no existe o no está publicado.";
const LINK_NOT_FOUND = "Ese artículo no está ligado a este ticket.";
const TICKET_CLOSED =
  "Este ticket ya está cerrado: sus artículos ligados ya no cambian.";
const NO_PERMISSION =
  "No tienes permiso para ligar artículos de la base de conocimiento a tickets.";

class LinkRejected extends Error {}

function cleanId(value: unknown): string {
  return String(value ?? "").slice(0, 36);
}

async function mayLink(
  viewerUserId: string,
  organizationId: string | null,
  operation: string,
): Promise<StaffMember | null> {
  const manages = await assertStaffPermission(
    viewerUserId,
    "console.ticket.manage",
    { organizationId, action: operation },
  );
  if (!manages) return null;
  const reads = await assertStaffPermission(viewerUserId, "console.kb.read", {
    organizationId,
    action: operation,
  });
  return reads ? manages : null;
}

function formatNumber(number: number): string {
  return `TK-${String(number).padStart(4, "0")}`;
}

export async function linkArticleToTicket(
  viewerUserId: string,
  ticketId: string,
  articleId: string,
): Promise<TicketLinkResult> {
  const id = cleanId(ticketId);
  const wanted = cleanId(articleId);
  const found = await db.supportTicket.findUnique({
    where: { id },
    select: { organizationId: true },
  });
  const staff = await mayLink(
    viewerUserId,
    found?.organizationId ?? null,
    "ticket.link_article",
  );
  if (!staff) return { ok: false, formError: NO_PERMISSION };
  if (!found) return { ok: false, formError: TICKET_NOT_FOUND };
  const article = await db.kbArticle.findUnique({
    where: { id: wanted },
    select: { id: true, key: true, status: true },
  });
  if (!article || article.status !== "PUBLISHED") {
    return { ok: false, formError: ARTICLE_NOT_FOUND };
  }
  const trace = await requestTrace();
  try {
    return await forOrganization(found.organizationId).$transaction(
      async (tx) => {
        const [locked] = await lockRows(tx, "supportTicket", [id]);
        if (!locked) throw new LinkRejected(TICKET_NOT_FOUND);
        const ticket = await tx.supportTicket.findFirstOrThrow({
          where: { id },
          select: { number: true, status: true },
        });
        if (ticket.status === "CLOSED") throw new LinkRejected(TICKET_CLOSED);
        const active = await tx.supportTicketArticle.findFirst({
          where: { ticketId: id, activeKey: article.id },
          select: { id: true },
        });
        if (active) return { ok: true, repeated: true } as const;
        await tx.supportTicketArticle.create({
          data: {
            id: newId(),
            organizationId: found.organizationId,
            ticketId: id,
            articleId: article.id,
            activeKey: article.id,
            linkedByUserId: staff.userId,
          },
        });
        await recordPlatformEvent(platformAuditWriterOf(tx), {
          actorUserId: staff.userId,
          actorRole: staff.role,
          action: "console.ticket_article_linked",
          outcome: "SUCCESS",
          organizationId: found.organizationId,
          target: { type: "support_ticket", id },
          correlationId: trace.correlationId,
          ipAddress: trace.ip,
          metadata: { ticket: formatNumber(ticket.number), clave: article.key },
        });
        return { ok: true } as const;
      },
      LOCKING_TRANSACTION,
    );
  } catch (error) {
    if (error instanceof LinkRejected) {
      return { ok: false, formError: error.message };
    }
    throw error;
  }
}

export async function unlinkArticleFromTicket(
  viewerUserId: string,
  ticketId: string,
  linkId: string,
): Promise<TicketLinkResult> {
  const id = cleanId(ticketId);
  const wantedLink = cleanId(linkId);
  const found = await db.supportTicket.findUnique({
    where: { id },
    select: { organizationId: true },
  });
  const staff = await mayLink(
    viewerUserId,
    found?.organizationId ?? null,
    "ticket.unlink_article",
  );
  if (!staff) return { ok: false, formError: NO_PERMISSION };
  if (!found) return { ok: false, formError: TICKET_NOT_FOUND };
  const client = forOrganization(found.organizationId);
  const known = await client.supportTicketArticle.findFirst({
    where: { id: wantedLink, ticketId: id },
    select: { articleId: true },
  });
  if (!known) return { ok: false, formError: LINK_NOT_FOUND };
  const article = await db.kbArticle.findUnique({
    where: { id: known.articleId },
    select: { key: true },
  });
  const trace = await requestTrace();
  try {
    return await client.$transaction(async (tx) => {
      const [locked] = await lockRows(tx, "supportTicket", [id]);
      if (!locked) throw new LinkRejected(TICKET_NOT_FOUND);
      const ticket = await tx.supportTicket.findFirstOrThrow({
        where: { id },
        select: { number: true, status: true },
      });
      if (ticket.status === "CLOSED") throw new LinkRejected(TICKET_CLOSED);
      const link = await tx.supportTicketArticle.findFirst({
        where: { id: wantedLink, ticketId: id },
        select: {
          id: true,
          articleId: true,
          unlinkedAt: true,
        },
      });
      if (!link || link.articleId !== known.articleId) {
        throw new LinkRejected(LINK_NOT_FOUND);
      }
      if (link.unlinkedAt) return { ok: true, repeated: true } as const;
      await tx.supportTicketArticle.update({
        where: { id: link.id },
        data: {
          activeKey: null,
          unlinkedAt: new Date(),
          unlinkedByUserId: staff.userId,
        },
      });
      await recordPlatformEvent(platformAuditWriterOf(tx), {
        actorUserId: staff.userId,
        actorRole: staff.role,
        action: "console.ticket_article_unlinked",
        outcome: "SUCCESS",
        organizationId: found.organizationId,
        target: { type: "support_ticket", id },
        correlationId: trace.correlationId,
        ipAddress: trace.ip,
        metadata: {
          ticket: formatNumber(ticket.number),
          clave: article?.key ?? "",
        },
      });
      return { ok: true } as const;
    }, LOCKING_TRANSACTION);
  } catch (error) {
    if (error instanceof LinkRejected) {
      return { ok: false, formError: error.message };
    }
    throw error;
  }
}

export type TicketArticleLink = {
  linkId: string;
  articleId: string;
  key: string;
  title: string;
  status: KbStatus;
  linkedByName: string;
  linkedAt: Date;
};

export async function listTicketArticles(
  viewerUserId: string,
  ticketId: string,
): Promise<TicketArticleLink[]> {
  const id = cleanId(ticketId);
  const found = await db.supportTicket.findUnique({
    where: { id },
    select: { organizationId: true },
  });
  const ticketReader = await assertStaffPermission(
    viewerUserId,
    "console.ticket.read",
    {
      organizationId: found?.organizationId ?? null,
      action: "ticket.articles",
    },
  );
  if (!ticketReader) return [];
  const kbReader = await assertStaffPermission(
    viewerUserId,
    "console.kb.read",
    {
      organizationId: found?.organizationId ?? null,
      action: "ticket.articles",
    },
  );
  if (!kbReader || !found) return [];
  const seesArchived = await staffMay(viewerUserId, "console.kb.manage");
  const links = await forOrganization(
    found.organizationId,
  ).supportTicketArticle.findMany({
    where: { ticketId: id, unlinkedAt: null },
    orderBy: [{ linkedAt: "asc" }, { id: "asc" }],
    take: 100,
    select: {
      id: true,
      articleId: true,
      linkedByUserId: true,
      linkedAt: true,
    },
  });
  if (links.length === 0) return [];
  const articles = await db.kbArticle.findMany({
    where: { id: { in: links.map((link) => link.articleId) } },
    select: { id: true, key: true, title: true, status: true },
  });
  const byId = new Map(articles.map((article) => [article.id, article]));
  const names = await namesOf(links.map((link) => link.linkedByUserId));
  return links.flatMap((link) => {
    const article = byId.get(link.articleId);
    if (!article) return [];
    if (!seesArchived && article.status !== "PUBLISHED") return [];
    return [
      {
        linkId: link.id,
        articleId: article.id,
        key: article.key,
        title: article.title,
        status: article.status,
        linkedByName: names.get(link.linkedByUserId) ?? "Cuenta sin nombre",
        linkedAt: link.linkedAt,
      },
    ];
  });
}
