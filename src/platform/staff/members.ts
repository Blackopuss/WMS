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
export type StaffMember = {
  userId: string;
  role: StaffRole;
};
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
export async function isPlatformStaff(userId: string): Promise<boolean> {
  return (await getStaffMember(userId)) !== null;
}
export async function staffMay(
  userId: string,
  permission: StaffPermission,
): Promise<boolean> {
  const member = await getStaffMember(userId);
  return member !== null && staffRoleCan(member.role, permission);
}
export async function assertStaffPermission(
  userId: string,
  permission: StaffPermission,
  about: {
    organizationId?: string | null;
    action?: string;
  } = {},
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
export const DENIAL_REPEAT_MS = 10 * 60 * 1000;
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
export async function listPlatformLog(
  viewerUserId: string,
  options: Parameters<typeof listPlatformEvents>[0],
): ReturnType<typeof listPlatformEvents> {
  if (!(await assertStaffPermission(viewerUserId, "console.audit.read"))) {
    return { rows: [], total: 0, page: 1, pages: 1 };
  }
  return listPlatformEvents(options);
}
