import "server-only";

import {
  listPlatformEvents,
  recordPlatformEventSafely,
} from "@/platform/audit";
import { db } from "@/server";

import {
  isStaffRole,
  staffRoleCan,
  type StaffPermission,
  type StaffRole,
} from "./permissions";
import { requestTrace } from "./trace";

/**
 * Who is platform staff and with what role (WMS-105, ADR 0096). Read from
 * the database on every call: a role taken away by the command line stops
 * working on the next request. No module-level values come from other
 * platform areas (they import each other through notifications and
 * authorization; ES modules resolve that only if nothing runs at load).
 */

export type StaffMember = { userId: string; role: StaffRole };

/** The active staff row of the account, or null. */
export async function getStaffMember(
  userId: string,
): Promise<StaffMember | null> {
  if (typeof userId !== "string" || userId.length === 0) return null;
  const row = await db.platformStaff.findFirst({
    where: { userId: userId.slice(0, 36), disabledAt: null },
    select: { userId: true, role: true },
  });
  if (!row || !isStaffRole(row.role)) return null;
  return { userId: row.userId, role: row.role };
}

/** Whether the account is active platform staff (any role). */
export async function isPlatformStaff(userId: string): Promise<boolean> {
  return (await getStaffMember(userId)) !== null;
}

/** Whether the account is active staff and its role has the permission. */
export async function staffMay(
  userId: string,
  permission: StaffPermission,
): Promise<boolean> {
  const member = await getStaffMember(userId);
  return member !== null && staffRoleCan(member.role, permission);
}

/**
 * The check every console service makes again, whatever the page did. A
 * refusal leaves a DENIED event (who, what permission, about which
 * company), written on its own so it stays even if the caller fails.
 */
export async function assertStaffPermission(
  userId: string,
  permission: StaffPermission,
  about: { organizationId?: string | null; action?: string } = {},
): Promise<StaffMember | null> {
  const member = await getStaffMember(userId);
  if (member && staffRoleCan(member.role, permission)) return member;
  await recordDenial({
    userId,
    role: member?.role ?? null,
    action: "console.permission_denied",
    permission,
    organizationId: about.organizationId ?? null,
    operation: about.action ?? null,
  });
  return null;
}

/** The same refusal of the same person within this time is logged once. */
export const DENIAL_REPEAT_MS = 10 * 60 * 1000;

/**
 * Logs a refusal (ADR 0096), once per person, kind and permission within
 * `DENIAL_REPEAT_MS`, so nobody can bury the log under repeated attempts.
 * The permission goes in the target (indexed with the person and time).
 */
export async function recordDenial(input: {
  userId: string;
  role: StaffRole | null;
  action: "console.permission_denied" | "console.access_denied";
  permission: StaffPermission;
  organizationId?: string | null;
  operation?: string | null;
}): Promise<void> {
  const actorUserId =
    typeof input.userId === "string" ? input.userId.slice(0, 36) : null;
  if (actorUserId) {
    const recent = await db.platformAuditEvent.findFirst({
      where: {
        actorUserId,
        action: input.action,
        targetType: "permission",
        targetId: input.permission,
        eventOrganizationId: input.organizationId ?? null,
        createdAt: { gt: new Date(Date.now() - DENIAL_REPEAT_MS) },
      },
      select: { id: true },
    });
    if (recent) return;
  }
  const trace = await requestTrace();
  await recordPlatformEventSafely({
    actorUserId,
    actorRole: input.role,
    action: input.action,
    outcome: "DENIED",
    target: { type: "permission", id: input.permission },
    organizationId: input.organizationId ?? null,
    correlationId: trace.correlationId,
    ipAddress: trace.ip,
    metadata: { permiso: input.permission, operacion: input.operation ?? null },
  });
}

export type StaffListRow = {
  userId: string;
  name: string;
  email: string;
  role: StaffRole;
  mfaEnabled: boolean;
  createdAt: Date;
  disabledAt: Date | null;
};

/** The staff and their roles (`console.staff.read`); [] for anyone else. */
export async function listStaff(viewerUserId: string): Promise<StaffListRow[]> {
  if (!(await assertStaffPermission(viewerUserId, "console.staff.read"))) {
    return [];
  }
  const rows = await db.platformStaff.findMany({
    orderBy: [{ disabledAt: "asc" }, { createdAt: "asc" }, { userId: "asc" }],
    take: 200,
    select: {
      userId: true,
      role: true,
      createdAt: true,
      disabledAt: true,
      user: { select: { name: true, email: true, twoFactorEnabled: true } },
    },
  });
  return rows
    .filter((row) => isStaffRole(row.role))
    .map((row) => ({
      userId: row.userId,
      name: row.user.name,
      email: row.user.email,
      role: row.role as StaffRole,
      mfaEnabled: Boolean(row.user.twoFactorEnabled),
      createdAt: row.createdAt,
      disabledAt: row.disabledAt,
    }));
}

/**
 * One page of the platform audit log, only for `console.audit.read`
 * (checked here too, ADR 0096); an empty page for anyone else.
 */
export async function listPlatformLog(
  viewerUserId: string,
  options: Parameters<typeof listPlatformEvents>[0],
): ReturnType<typeof listPlatformEvents> {
  if (!(await assertStaffPermission(viewerUserId, "console.audit.read"))) {
    return { rows: [], total: 0, page: 1, pages: 1 };
  }
  return listPlatformEvents(options);
}
