import "server-only";

import { z } from "zod";

import { log } from "@/lib";
import { deleteFile, storeFile } from "@/platform/files";

export const SUBJECT_MIN = 3;
export const SUBJECT_MAX = 120;
export const BODY_MAX = 5000;
export const NOTE_MAX = 200;
export const MINUTES_MAX = 1440;
export const ATTACHMENTS_PER_MESSAGE = 3;
export const ATTACHMENTS_TOTAL_BYTES = 10 * 1024 * 1024;
export const OPEN_TICKETS_MAX = 20;
export const MESSAGES_PER_TICKET_MAX = 200;
export const TICKETS_PAGE_SIZE = 25;
export const SUPPORT_STAFF_NAME = "Soporte de WARESYS";

export type SupportActor = { organizationId: string; userId: string };

export type UploadedImage = { name: string; bytes: Uint8Array };

export type TicketField =
  | "subject"
  | "category"
  | "priority"
  | "body"
  | "attachments"
  | "minutes"
  | "note"
  | "status"
  | "assignee";

export type TicketFailure = {
  ok: false;
  formError?: string;
  fieldErrors?: Partial<Record<TicketField, string>>;
};

export class TicketRejected extends Error {
  constructor(readonly result: TicketFailure) {
    super("support ticket rejected");
  }
}

export function refuse(message: string, field?: TicketField): never {
  throw new TicketRejected(
    field
      ? { ok: false, fieldErrors: { [field]: message } }
      : { ok: false, formError: message },
  );
}

export function oneLine(value: unknown): string {
  return String(value ?? "")
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function writtenText(value: unknown): string {
  return String(value ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export const subjectSchema = z
  .string()
  .transform(oneLine)
  .pipe(
    z
      .string()
      .min(SUBJECT_MIN, "Escribe un asunto de al menos 3 caracteres.")
      .max(SUBJECT_MAX, "El asunto puede tener hasta 120 caracteres."),
  );

export const bodySchema = z
  .string()
  .transform(writtenText)
  .pipe(
    z
      .string()
      .min(1, "Escribe tu mensaje.")
      .max(BODY_MAX, "El mensaje puede tener hasta 5,000 caracteres."),
  );

export const NOT_FOUND = "Este ticket no existe.";
export const CLOSED_MESSAGE =
  "Este ticket ya está cerrado. Si el problema sigue, abre un ticket nuevo.";

export function isNumberClash(error: unknown): boolean {
  return (
    (error as { code?: string }).code === "P2002" &&
    JSON.stringify((error as { meta?: unknown }).meta ?? "").includes("number")
  );
}

export function checkAttachments(
  attachments: readonly UploadedImage[],
): string | null {
  const real = attachments.filter((file) => file.bytes.byteLength > 0);
  if (real.length > ATTACHMENTS_PER_MESSAGE) {
    return "Adjunta hasta 3 imágenes por mensaje.";
  }
  const total = real.reduce((sum, file) => sum + file.bytes.byteLength, 0);
  if (total > ATTACHMENTS_TOTAL_BYTES) {
    return "Las imágenes de un mensaje pueden pesar hasta 10 MB en total.";
  }
  return null;
}

export async function storeAttachments(
  actor: SupportActor,
  attachments: readonly UploadedImage[],
): Promise<{ ok: true; fileIds: string[] } | { ok: false; error: string }> {
  const fileIds: string[] = [];
  for (const file of attachments) {
    if (file.bytes.byteLength === 0) continue;
    const stored = await storeFile(actor, {
      purpose: "support_attachment",
      name: file.name,
      bytes: file.bytes,
    });
    if (!stored.ok) {
      await discardAttachments(actor, fileIds);
      return { ok: false, error: stored.error };
    }
    fileIds.push(stored.fileId);
  }
  return { ok: true, fileIds };
}

export async function discardAttachments(
  actor: SupportActor,
  fileIds: readonly string[],
): Promise<void> {
  for (const fileId of fileIds) {
    try {
      await deleteFile(actor, fileId);
    } catch (error) {
      log.error("support.attachment_discard_failed", error, {
        organizationId: actor.organizationId,
      });
    }
  }
}

export function literal(term: string): string {
  return term.replace(/[\\%_]/g, "\\$&");
}
