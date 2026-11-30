import "server-only";

import { log, newId } from "@/lib";
import { db } from "@/server";

import { sanitizeMetadata, type AuditMetadata } from "./sanitize";

/**
 * Platform audit log (WMS-105, ADR 0096): what the platform staff does in
 * the internal console. Kept apart from `audit_event`, which belongs to one
 * company and its people read it. Append-only (database triggers reject
 * UPDATE and DELETE for every user, the application included).
 *
 * Written with the client of the operation when there is a transaction (the
 * change and its record exist together), and on its own for refusals and
 * failures, which must not roll back with the operation.
 */

const ACTION = /^[a-z][a-z_]*(\.[a-z][a-z_]*)+$/;
const ID = /^[0-9a-f-]{36}$/i;

export type PlatformAuditOutcome = "SUCCESS" | "DENIED" | "FAILED";

export type PlatformEventInput = {
  /** Null for the command line or the system. */
  actorUserId: string | null;
  actorRole?: string | null;
  /** Dotted name, e.g. "console.plan_assigned". */
  action: string;
  outcome: PlatformAuditOutcome;
  target?: { type: string; id: string };
  /** Company the event is about, when there is one. */
  organizationId?: string | null;
  reason?: string | null;
  /** Same value for everything one request did. */
  correlationId?: string | null;
  metadata?: AuditMetadata;
  ipAddress?: string | null;
};

type PlatformEventData = {
  id: string;
  actorUserId: string | null;
  actorRole: string | null;
  action: string;
  outcome: PlatformAuditOutcome;
  targetType: string | null;
  targetId: string | null;
  eventOrganizationId: string | null;
  reason: string | null;
  correlationId: string;
  metadata?: NonNullable<ReturnType<typeof sanitizeMetadata>>;
  ipAddress: string | null;
};

/** A transaction or the client: anything that can create the rows. */
type PlatformEventWriter = {
  platformAuditEvent: {
    create(args: { data: PlatformEventData }): PromiseLike<unknown>;
  };
};

export async function recordPlatformEvent(
  client: PlatformEventWriter,
  event: PlatformEventInput,
): Promise<void> {
  if (!ACTION.test(event.action) || event.action.length > 80) {
    throw new Error(`Invalid platform audit action "${event.action}"`);
  }
  const metadata = sanitizeMetadata(event.metadata);
  const organizationId = event.organizationId
    ? String(event.organizationId).slice(0, 36)
    : null;
  await client.platformAuditEvent.create({
    data: {
      id: newId(),
      actorUserId: event.actorUserId,
      actorRole: event.actorRole?.slice(0, 16) ?? null,
      action: event.action,
      outcome: event.outcome,
      targetType: event.target?.type.slice(0, 40) ?? null,
      targetId: event.target ? String(event.target.id).slice(0, 64) : null,
      eventOrganizationId: organizationId,
      reason: event.reason?.trim().slice(0, 500) || null,
      correlationId:
        event.correlationId && ID.test(event.correlationId)
          ? event.correlationId
          : newId(),
      ...(metadata ? { metadata } : {}),
      ipAddress: event.ipAddress?.slice(0, 64) ?? null,
    },
  });
}

/**
 * Records an event on its own, never failing the caller: a refusal must be
 * answered even if the log cannot be written (the error goes to the server
 * log, which the operations alerts watch).
 */
export async function recordPlatformEventSafely(
  event: PlatformEventInput,
): Promise<void> {
  try {
    await recordPlatformEvent(db, event);
  } catch (error) {
    log.error("platform_audit.write_failed", error, { action: event.action });
  }
}

export type PlatformEventRow = {
  id: string;
  actorUserId: string | null;
  actorName: string | null;
  actorEmail: string | null;
  actorRole: string | null;
  action: string;
  outcome: PlatformAuditOutcome;
  targetType: string | null;
  targetId: string | null;
  organizationId: string | null;
  organizationName: string | null;
  reason: string | null;
  correlationId: string;
  metadata: unknown;
  ipAddress: string | null;
  createdAt: Date;
};

export const PLATFORM_EVENTS_PAGE_SIZE = 50;

/**
 * One page of the platform log, newest first (stable order ending in id).
 * Who may read it is decided by the caller (`console.audit.read`).
 */
export async function listPlatformEvents(options: {
  page?: number;
  outcome?: PlatformAuditOutcome | null;
  organizationId?: string | null;
}): Promise<{
  rows: PlatformEventRow[];
  total: number;
  page: number;
  pages: number;
}> {
  const where = {
    ...(options.outcome ? { outcome: options.outcome } : {}),
    ...(options.organizationId
      ? { eventOrganizationId: String(options.organizationId).slice(0, 36) }
      : {}),
  };
  const total = await db.platformAuditEvent.count({ where });
  const pages = Math.max(1, Math.ceil(total / PLATFORM_EVENTS_PAGE_SIZE));
  const page = Math.min(Math.max(1, Math.floor(options.page ?? 1)), pages);
  const rows = await db.platformAuditEvent.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * PLATFORM_EVENTS_PAGE_SIZE,
    take: PLATFORM_EVENTS_PAGE_SIZE,
  });
  const actorIds = [
    ...new Set(rows.map((row) => row.actorUserId).filter(Boolean)),
  ] as string[];
  const companyIds = [
    ...new Set(rows.map((row) => row.eventOrganizationId).filter(Boolean)),
  ] as string[];
  const [actors, companies] = await Promise.all([
    actorIds.length
      ? db.user.findMany({
          where: { id: { in: actorIds } },
          select: { id: true, name: true, email: true },
        })
      : [],
    companyIds.length
      ? db.organization.findMany({
          where: { id: { in: companyIds } },
          select: { id: true, name: true },
        })
      : [],
  ]);
  const actorById = new Map(actors.map((a) => [a.id, a]));
  const companyById = new Map(companies.map((c) => [c.id, c.name]));
  return {
    total,
    page,
    pages,
    rows: rows.map((row) => ({
      id: row.id,
      actorUserId: row.actorUserId,
      actorName: row.actorUserId
        ? (actorById.get(row.actorUserId)?.name ?? null)
        : null,
      actorEmail: row.actorUserId
        ? (actorById.get(row.actorUserId)?.email ?? null)
        : null,
      actorRole: row.actorRole,
      action: row.action,
      outcome: row.outcome,
      targetType: row.targetType,
      targetId: row.targetId,
      organizationId: row.eventOrganizationId,
      organizationName: row.eventOrganizationId
        ? (companyById.get(row.eventOrganizationId) ?? null)
        : null,
      reason: row.reason,
      correlationId: row.correlationId,
      metadata: row.metadata,
      ipAddress: row.ipAddress,
      createdAt: row.createdAt,
    })),
  };
}

/** What each platform action means, for the console (Spanish). */
export const PLATFORM_ACTION_LABELS: Record<string, string> = {
  "console.company_viewed": "Abrió la ficha de una empresa",
  "console.access_denied": "Intentó abrir una pantalla sin permiso",
  "console.permission_denied": "Intentó una operación sin permiso",
  "console.step_up_failed": "Falló la confirmación de identidad",
  "console.step_up_locked":
    "Llegó al límite de intentos al confirmar su identidad (se avisó a operaciones)",
  "console.plan_assigned": "Asignó plan y módulos",
  "console.payment_recorded": "Registró un pago",
  "console.payment_reversed": "Anuló un pago",
  "console.demo_created": "Creó una empresa de demostración",
  "console.support_entered": "Entró a una empresa como soporte",
  "staff.added": "Alta de personal (línea de comandos)",
  "staff.role_changed": "Cambio de rol del personal (línea de comandos)",
  "staff.removed": "Retiro de personal (línea de comandos)",
};

export function describePlatformAction(action: string): string {
  return PLATFORM_ACTION_LABELS[action] ?? action;
}
