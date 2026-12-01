import "server-only";

import { z } from "zod";

import { newId } from "@/lib";
import { recordPlatformEvent } from "@/platform/audit";
import {
  assertStaffPermission,
  requestTrace,
  staffMay,
  type StaffMember,
} from "@/platform/staff";
import { LOCKING_TRANSACTION, db, type TransactionClient } from "@/server";

import { diffLines, type DiffLine } from "./diff";
import { outsideLinks } from "./format";
import {
  KB_BODY_MAX,
  KB_FIRST_PUBLICATION,
  KB_PAGE_SIZE,
  KB_REASON_MAX,
  KB_SEARCH_LIMIT_MAX,
  KB_TITLE_MAX,
  KB_TITLE_MIN,
  articleKeyBase,
  articleKeyCandidate,
  isKbCategory,
  likeLiteral,
  searchWords,
  type KbCategory,
  type KbStatus,
} from "./rules";

export type KbField = "title" | "category" | "body" | "reason";

export type KbFailure = {
  ok: false;
  formError?: string;
  fieldErrors?: Partial<Record<KbField, string>>;
};

export type KbResult =
  | { ok: true; articleId: string; repeated?: true; version?: number }
  | KbFailure;

export const KB_NOT_FOUND = "Este artículo no existe.";
const NO_PERMISSION = "No tienes permiso para cambiar la base de conocimiento.";
const CHANGED_MEANWHILE =
  "Alguien cambió este artículo mientras lo editabas. Revisa lo que quedó y vuelve a guardar tus cambios.";
const KEY_ATTEMPTS = 20;

class KbRejected extends Error {
  constructor(readonly result: KbFailure) {
    super("knowledge base change rejected");
  }
}

function refuse(message: string, field?: KbField): never {
  throw new KbRejected(
    field
      ? { ok: false, fieldErrors: { [field]: message } }
      : { ok: false, formError: message },
  );
}

function oneLine(value: unknown): string {
  return String(value ?? "")
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function writtenText(value: unknown): string {
  return String(value ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const titleSchema = z
  .string()
  .transform(oneLine)
  .pipe(
    z
      .string()
      .min(KB_TITLE_MIN, "Escribe un título de al menos 3 caracteres.")
      .max(KB_TITLE_MAX, "El título puede tener hasta 160 caracteres."),
  );

const bodySchema = z
  .string()
  .transform(writtenText)
  .pipe(
    z
      .string()
      .min(1, "Escribe el contenido del artículo.")
      .max(KB_BODY_MAX, "El artículo puede tener hasta 20,000 caracteres."),
  )
  .refine((body) => outsideLinks(body).length === 0, {
    message:
      "Los enlaces solo pueden llevar a pantallas de WARESYS: escríbelos como [texto](/ruta).",
  });

const reasonSchema = z
  .string()
  .transform(oneLine)
  .pipe(
    z
      .string()
      .max(KB_REASON_MAX, "El motivo puede tener hasta 300 caracteres."),
  );

type ArticleText = {
  title: string;
  category: KbCategory;
  body: string;
  reason: string;
};

function readText(input: {
  title: unknown;
  category: unknown;
  body: unknown;
  reason?: unknown;
}): { ok: true; text: ArticleText } | KbFailure {
  const fieldErrors: NonNullable<KbFailure["fieldErrors"]> = {};
  const title = titleSchema.safeParse(String(input.title ?? ""));
  const body = bodySchema.safeParse(String(input.body ?? ""));
  const reason = reasonSchema.safeParse(String(input.reason ?? ""));
  if (!title.success) fieldErrors.title = title.error.issues[0]!.message;
  if (!body.success) fieldErrors.body = body.error.issues[0]!.message;
  if (!reason.success) fieldErrors.reason = reason.error.issues[0]!.message;
  if (!isKbCategory(input.category))
    fieldErrors.category = "Elige una categoría.";
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };
  return {
    ok: true,
    text: {
      title: title.data!,
      category: input.category as KbCategory,
      body: body.data!,
      reason: reason.data!,
    },
  };
}

type LockedArticle = {
  id: string;
  key: string;
  title: string;
  category: KbCategory;
  status: KbStatus;
  body: string;
  versionCount: number;
  revision: number;
};

async function lockArticle(
  tx: TransactionClient,
  articleId: string,
): Promise<LockedArticle> {
  const rows = await tx.$queryRaw<
    { id: string }[]
  >`SELECT id FROM kb_article WHERE id = ${articleId} FOR UPDATE`;
  if (rows.length === 0) refuse(KB_NOT_FOUND);
  return tx.kbArticle.findUniqueOrThrow({
    where: { id: articleId },
    select: {
      id: true,
      key: true,
      title: true,
      category: true,
      status: true,
      body: true,
      versionCount: true,
      revision: true,
    },
  });
}

function expectedRevisionOf(value: unknown): number | null {
  if (value === undefined || value === null || value === "") return null;
  const number = Number(value);
  return Number.isInteger(number) ? number : -1;
}

function sameText(article: LockedArticle, text: ArticleText): boolean {
  return (
    article.title === text.title &&
    article.category === text.category &&
    article.body === text.body
  );
}

function checkRevision(article: LockedArticle, expected: number | null) {
  if (expected !== null && expected !== article.revision) {
    refuse(CHANGED_MEANWHILE);
  }
}

type Trace = { correlationId: string; ip: string | null };

async function audit(
  tx: TransactionClient,
  staff: StaffMember,
  trace: Trace,
  action: string,
  article: { id: string; key: string },
  metadata: Record<string, string | number> = {},
): Promise<void> {
  await recordPlatformEvent(tx, {
    actorUserId: staff.userId,
    actorRole: staff.role,
    action,
    outcome: "SUCCESS",
    target: { type: "kb_article", id: article.id },
    correlationId: trace.correlationId,
    ipAddress: trace.ip,
    metadata: { clave: article.key, ...metadata },
  });
}

async function onArticle(
  viewerUserId: string,
  articleId: string | null,
  operation: string,
  work: (
    tx: TransactionClient,
    staff: StaffMember,
    trace: Trace,
  ) => Promise<KbResult>,
): Promise<KbResult> {
  const staff = await assertStaffPermission(viewerUserId, "console.kb.manage", {
    action: operation,
  });
  if (!staff) return { ok: false, formError: NO_PERMISSION };
  const trace = await requestTrace();
  try {
    return await db.$transaction(
      (tx) => work(tx, staff, trace),
      LOCKING_TRANSACTION,
    );
  } catch (error) {
    if (error instanceof KbRejected) return error.result;
    if (articleId !== null && isMissingRow(error)) {
      return { ok: false, formError: KB_NOT_FOUND };
    }
    throw error;
  }
}

function isMissingRow(error: unknown): boolean {
  return (error as { code?: string }).code === "P2025";
}

function isKeyClash(error: unknown): boolean {
  return (
    (error as { code?: string }).code === "P2002" &&
    JSON.stringify((error as { meta?: unknown }).meta ?? "").includes("key")
  );
}

function cleanId(value: unknown): string {
  return String(value ?? "").slice(0, 36);
}

async function writeVersion(
  tx: TransactionClient,
  staff: StaffMember,
  article: LockedArticle,
  text: ArticleText,
  reason: string,
  now: Date,
): Promise<number> {
  const number = article.versionCount + 1;
  await tx.kbArticleVersion.create({
    data: {
      id: newId(),
      articleId: article.id,
      number,
      title: text.title,
      body: text.body,
      authorUserId: staff.userId,
      reason,
      createdAt: now,
    },
  });
  return number;
}

export async function createArticle(
  viewerUserId: string,
  input: {
    title: unknown;
    category: unknown;
    body: unknown;
    reason?: unknown;
    publish?: boolean;
  },
): Promise<KbResult> {
  const read = readText(input);
  if (!read.ok) return read;
  const { text } = read;
  const base = articleKeyBase(text.title);
  for (let attempt = 1; attempt <= KEY_ATTEMPTS; attempt += 1) {
    const key = articleKeyCandidate(base, attempt);
    try {
      return await onArticle(
        viewerUserId,
        null,
        "kb.create",
        async (tx, staff, trace) => {
          const id = newId();
          const now = new Date();
          await tx.kbArticle.create({
            data: {
              id,
              key,
              title: text.title,
              category: text.category,
              status: "DRAFT",
              body: text.body,
              createdByUserId: staff.userId,
              updatedByUserId: staff.userId,
              createdAt: now,
              updatedAt: now,
            },
          });
          await audit(tx, staff, trace, "console.kb_article_created", {
            id,
            key,
          });
          if (!input.publish) return { ok: true, articleId: id };
          const article = await lockArticle(tx, id);
          const version = await publishLocked(
            tx,
            staff,
            trace,
            article,
            text,
            now,
          );
          return { ok: true, articleId: id, version };
        },
      );
    } catch (error) {
      if (isKeyClash(error)) continue;
      throw error;
    }
  }
  return {
    ok: false,
    formError: "No se pudo crear una clave para este título. Cambia el título.",
  };
}

async function publishLocked(
  tx: TransactionClient,
  staff: StaffMember,
  trace: Trace,
  article: LockedArticle,
  text: ArticleText,
  now: Date,
): Promise<number> {
  const reason = text.reason || KB_FIRST_PUBLICATION;
  const version = await writeVersion(tx, staff, article, text, reason, now);
  await tx.kbArticle.update({
    where: { id: article.id },
    data: {
      title: text.title,
      category: text.category,
      body: text.body,
      status: "PUBLISHED",
      versionCount: version,
      publishedAt: now,
      updatedAt: now,
      updatedByUserId: staff.userId,
      revision: { increment: 1 },
    },
  });
  await audit(tx, staff, trace, "console.kb_article_published", article, {
    version,
  });
  return version;
}

export async function saveDraft(
  viewerUserId: string,
  articleId: string,
  input: {
    title: unknown;
    category: unknown;
    body: unknown;
    expectedRevision?: unknown;
  },
): Promise<KbResult> {
  const read = readText(input);
  if (!read.ok) return read;
  const expected = expectedRevisionOf(input.expectedRevision);
  const id = cleanId(articleId);
  return onArticle(viewerUserId, id, "kb.draft", async (tx, staff, trace) => {
    const article = await lockArticle(tx, id);
    if (article.status !== "DRAFT") {
      refuse(
        article.status === "PUBLISHED"
          ? "Este artículo ya está publicado: tus cambios crean una versión nueva."
          : "Este artículo está archivado. Restáuralo para editarlo.",
      );
    }
    const { text } = read;
    if (sameText(article, text)) {
      return { ok: true, articleId: id, repeated: true };
    }
    checkRevision(article, expected);
    await tx.kbArticle.update({
      where: { id },
      data: {
        title: text.title,
        category: text.category,
        body: text.body,
        updatedAt: new Date(),
        updatedByUserId: staff.userId,
        revision: { increment: 1 },
      },
    });
    await audit(tx, staff, trace, "console.kb_draft_saved", article);
    return { ok: true, articleId: id };
  });
}

export async function publishDraft(
  viewerUserId: string,
  articleId: string,
  input: {
    title: unknown;
    category: unknown;
    body: unknown;
    reason?: unknown;
    expectedRevision?: unknown;
  },
): Promise<KbResult> {
  const read = readText(input);
  if (!read.ok) return read;
  const expected = expectedRevisionOf(input.expectedRevision);
  const id = cleanId(articleId);
  return onArticle(viewerUserId, id, "kb.publish", async (tx, staff, trace) => {
    const article = await lockArticle(tx, id);
    if (article.status === "PUBLISHED") {
      if (!sameText(article, read.text)) refuse(CHANGED_MEANWHILE);
      return {
        ok: true,
        articleId: id,
        repeated: true,
        version: article.versionCount,
      };
    }
    if (article.status === "ARCHIVED") {
      refuse("Este artículo está archivado. Restáuralo para publicarlo.");
    }
    checkRevision(article, expected);
    const version = await publishLocked(
      tx,
      staff,
      trace,
      article,
      read.text,
      new Date(),
    );
    return { ok: true, articleId: id, version };
  });
}

export async function editPublishedArticle(
  viewerUserId: string,
  articleId: string,
  input: {
    title: unknown;
    category: unknown;
    body: unknown;
    reason: unknown;
    expectedRevision?: unknown;
  },
): Promise<KbResult> {
  const read = readText(input);
  if (!read.ok) return read;
  if (read.text.reason === "") {
    return {
      ok: false,
      fieldErrors: { reason: "Escribe el motivo del cambio." },
    };
  }
  const expected = expectedRevisionOf(input.expectedRevision);
  const id = cleanId(articleId);
  return onArticle(viewerUserId, id, "kb.edit", async (tx, staff, trace) => {
    const article = await lockArticle(tx, id);
    if (article.status === "DRAFT") {
      refuse("Este artículo todavía es un borrador: guárdalo o publícalo.");
    }
    if (article.status === "ARCHIVED") {
      refuse("Este artículo está archivado. Restáuralo para editarlo.");
    }
    const { text } = read;
    if (sameText(article, text)) {
      return {
        ok: true,
        articleId: id,
        repeated: true,
        version: article.versionCount,
      };
    }
    checkRevision(article, expected);
    const now = new Date();
    const version = await writeVersion(
      tx,
      staff,
      article,
      text,
      text.reason,
      now,
    );
    await tx.kbArticle.update({
      where: { id },
      data: {
        title: text.title,
        category: text.category,
        body: text.body,
        versionCount: version,
        updatedAt: now,
        updatedByUserId: staff.userId,
        revision: { increment: 1 },
      },
    });
    await audit(tx, staff, trace, "console.kb_article_edited", article, {
      version,
    });
    return { ok: true, articleId: id, version };
  });
}

export async function archiveArticle(
  viewerUserId: string,
  articleId: string,
): Promise<KbResult> {
  const id = cleanId(articleId);
  return onArticle(viewerUserId, id, "kb.archive", async (tx, staff, trace) => {
    const article = await lockArticle(tx, id);
    if (article.status === "ARCHIVED") {
      return { ok: true, articleId: id, repeated: true };
    }
    const now = new Date();
    await tx.kbArticle.update({
      where: { id },
      data: {
        status: "ARCHIVED",
        archivedAt: now,
        updatedAt: now,
        updatedByUserId: staff.userId,
        revision: { increment: 1 },
      },
    });
    await audit(tx, staff, trace, "console.kb_article_archived", article);
    return { ok: true, articleId: id };
  });
}

export async function restoreArticle(
  viewerUserId: string,
  articleId: string,
): Promise<KbResult> {
  const id = cleanId(articleId);
  return onArticle(viewerUserId, id, "kb.restore", async (tx, staff, trace) => {
    const article = await lockArticle(tx, id);
    if (article.status !== "ARCHIVED") {
      return { ok: true, articleId: id, repeated: true };
    }
    const status = article.versionCount > 0 ? "PUBLISHED" : "DRAFT";
    await tx.kbArticle.update({
      where: { id },
      data: {
        status,
        archivedAt: null,
        updatedAt: new Date(),
        updatedByUserId: staff.userId,
        revision: { increment: 1 },
      },
    });
    await audit(tx, staff, trace, "console.kb_article_restored", article, {
      queda: status === "PUBLISHED" ? "Publicado" : "Borrador",
    });
    return { ok: true, articleId: id };
  });
}

export type KbStatusFilter = "active" | KbStatus | "all";

export function isKbStatusFilter(value: unknown): value is KbStatusFilter {
  return (
    value === "active" ||
    value === "all" ||
    value === "DRAFT" ||
    value === "PUBLISHED" ||
    value === "ARCHIVED"
  );
}

function wordsWhere(words: string[]) {
  return words.map((word) => {
    const term = likeLiteral(word);
    return {
      OR: [
        { title: { contains: term } },
        { key: { contains: term } },
        { body: { contains: term } },
      ],
    };
  });
}

function statusWhere(
  manages: boolean,
  filter: KbStatusFilter,
): { status?: KbStatus | { in: KbStatus[] } } {
  if (!manages) return { status: "PUBLISHED" };
  if (filter === "all") return {};
  if (filter === "active") return { status: { in: ["DRAFT", "PUBLISHED"] } };
  return { status: filter };
}

export type KbArticleRow = {
  id: string;
  key: string;
  title: string;
  category: KbCategory;
  status: KbStatus;
  versionCount: number;
  updatedAt: Date;
};

const ROW_SELECT = {
  id: true,
  key: true,
  title: true,
  category: true,
  status: true,
  versionCount: true,
  updatedAt: true,
} as const;

export async function listArticles(
  viewerUserId: string,
  options: {
    search?: string;
    category?: KbCategory | null;
    status?: KbStatusFilter;
    page?: number;
  } = {},
): Promise<{
  rows: KbArticleRow[];
  total: number;
  page: number;
  pages: number;
  manages: boolean;
}> {
  if (!(await assertStaffPermission(viewerUserId, "console.kb.read"))) {
    return { rows: [], total: 0, page: 1, pages: 1, manages: false };
  }
  const manages = await staffMay(viewerUserId, "console.kb.manage");
  const where = {
    ...statusWhere(manages, options.status ?? "active"),
    ...(options.category && isKbCategory(options.category)
      ? { category: options.category }
      : {}),
    AND: wordsWhere(searchWords(options.search)),
  };
  const total = await db.kbArticle.count({ where });
  const pages = Math.max(1, Math.ceil(total / KB_PAGE_SIZE));
  const requested = Math.floor(Number(options.page ?? 1));
  const page = Math.min(
    Math.max(1, Number.isFinite(requested) ? requested : 1),
    pages,
  );
  const rows = await db.kbArticle.findMany({
    where,
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * KB_PAGE_SIZE,
    take: KB_PAGE_SIZE,
    select: ROW_SELECT,
  });
  return { rows, total, page, pages, manages };
}

export async function searchArticles(
  viewerUserId: string,
  text: string,
  limit: number,
): Promise<KbArticleRow[]> {
  if (!(await assertStaffPermission(viewerUserId, "console.kb.read"))) {
    return [];
  }
  const words = searchWords(text);
  if (words.length === 0) return [];
  const take = Math.min(
    Math.max(1, Math.floor(Number.isFinite(limit) ? limit : 1)),
    KB_SEARCH_LIMIT_MAX,
  );
  return db.kbArticle.findMany({
    where: { status: "PUBLISHED", AND: wordsWhere(words) },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    take,
    select: ROW_SELECT,
  });
}

export type KbVersionRow = {
  number: number;
  title: string;
  authorName: string;
  reason: string;
  createdAt: Date;
};

export type KbArticleDetail = KbArticleRow & {
  body: string;
  revision: number;
  createdAt: Date;
  publishedAt: Date | null;
  archivedAt: Date | null;
  createdByName: string;
  updatedByName: string;
  versions: KbVersionRow[];
  comparison: {
    from: number;
    to: number;
    lines: DiffLine[] | null;
    before: string;
    after: string;
  } | null;
};

const VERSIONS_SHOWN = 200;

export async function getArticle(
  viewerUserId: string,
  articleId: string,
  options: { compare?: number } = {},
): Promise<KbArticleDetail | null> {
  const id = cleanId(articleId);
  if (
    !(await assertStaffPermission(viewerUserId, "console.kb.read", {
      action: "kb.read",
    }))
  ) {
    return null;
  }
  const manages = await staffMay(viewerUserId, "console.kb.manage");
  const article = await db.kbArticle.findUnique({
    where: { id },
    select: {
      ...ROW_SELECT,
      body: true,
      revision: true,
      createdAt: true,
      publishedAt: true,
      archivedAt: true,
      createdByUserId: true,
      updatedByUserId: true,
    },
  });
  if (!article) return null;
  if (!manages && article.status !== "PUBLISHED") return null;
  const versions = await db.kbArticleVersion.findMany({
    where: { articleId: id },
    orderBy: { number: "desc" },
    take: VERSIONS_SHOWN,
    select: {
      number: true,
      title: true,
      authorUserId: true,
      reason: true,
      createdAt: true,
    },
  });
  const names = await namesOf([
    article.createdByUserId,
    article.updatedByUserId,
    ...versions.map((version) => version.authorUserId),
  ]);
  const nameOf = (userId: string) => names.get(userId) ?? "Cuenta sin nombre";
  const to = Math.floor(Number(options.compare));
  let comparison: KbArticleDetail["comparison"] = null;
  if (Number.isFinite(to) && to >= 2 && to <= article.versionCount) {
    const pair = await db.kbArticleVersion.findMany({
      where: { articleId: id, number: { in: [to - 1, to] } },
      orderBy: { number: "asc" },
      select: { number: true, title: true, body: true },
    });
    if (pair.length === 2) {
      const before = `${pair[0]!.title}\n\n${pair[0]!.body}`;
      const after = `${pair[1]!.title}\n\n${pair[1]!.body}`;
      comparison = {
        from: to - 1,
        to,
        lines: diffLines(before, after),
        before,
        after,
      };
    }
  }
  return {
    id: article.id,
    key: article.key,
    title: article.title,
    category: article.category,
    status: article.status,
    versionCount: article.versionCount,
    updatedAt: article.updatedAt,
    body: article.body,
    revision: article.revision,
    createdAt: article.createdAt,
    publishedAt: article.publishedAt,
    archivedAt: article.archivedAt,
    createdByName: nameOf(article.createdByUserId),
    updatedByName: nameOf(article.updatedByUserId),
    versions: versions.map((version) => ({
      number: version.number,
      title: version.title,
      authorName: nameOf(version.authorUserId),
      reason: version.reason,
      createdAt: version.createdAt,
    })),
    comparison,
  };
}

export async function namesOf(ids: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const users = await db.user.findMany({
    where: { id: { in: unique } },
    select: { id: true, name: true },
  });
  return new Map(users.map((user) => [user.id, user.name]));
}
