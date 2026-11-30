import "server-only";

import { notFound } from "next/navigation";
import { cache } from "react";

import { recordPlatformEventSafely } from "@/platform/audit";
import { requireSession } from "@/platform/auth";

import { getStaffMember } from "./members";
import {
  STAFF_ROLE_PERMISSIONS,
  staffRoleCan,
  type StaffPermission,
  type StaffRole,
} from "./permissions";
import { requestTrace } from "./trace";

export type StaffContext = {
  userId: string;
  name: string;
  role: StaffRole;
  /** What the server says this person may do; the navigation only mirrors it. */
  permissions: readonly StaffPermission[];
  can(permission: StaffPermission): boolean;
};

/** Session with two steps on and an active staff row; null otherwise. */
const loadStaff = cache(async (): Promise<StaffContext | null> => {
  const session = await requireSession();
  if (!session.mfaEnabled) return null;
  const member = await getStaffMember(session.user.id);
  if (!member) return null;
  const permissions = STAFF_ROLE_PERMISSIONS[member.role];
  return {
    userId: member.userId,
    name: session.user.name,
    role: member.role,
    permissions,
    can: (permission) => staffRoleCan(member.role, permission),
  };
});

/**
 * Guard of every page and action of the internal console (MOD-09,
 * ADR 0096): session, two steps already on, active staff row and the
 * permission of the screen. Anyone who is not staff gets "not found" (the
 * console does not announce itself); staff without the permission also get
 * "not found", and the attempt is logged.
 */
export async function requireStaff(
  permission: StaffPermission = "console.dashboard.read",
): Promise<StaffContext> {
  const staff = await loadStaff();
  if (!staff) notFound();
  if (!staff.can(permission)) {
    const trace = await requestTrace();
    await recordPlatformEventSafely({
      actorUserId: staff.userId,
      actorRole: staff.role,
      action: "console.access_denied",
      outcome: "DENIED",
      correlationId: trace.correlationId,
      ipAddress: trace.ip,
      metadata: { permiso: permission },
    });
    notFound();
  }
  return staff;
}
