import "server-only";
import { notFound } from "next/navigation";
import { cache } from "react";
import { requireSession } from "@/platform/auth";
import { getStaffMember, recordDenial } from "./members";
import {
  STAFF_ROLE_PERMISSIONS,
  staffRoleCan,
  type StaffPermission,
  type StaffRole,
} from "./permissions";
export type StaffContext = {
  userId: string;
  name: string;
  role: StaffRole;
  permissions: readonly StaffPermission[];
  can(permission: StaffPermission): boolean;
};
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
export async function requireStaff(
  permission: StaffPermission = "console.dashboard.read",
): Promise<StaffContext> {
  const staff = await loadStaff();
  if (!staff) notFound();
  if (!staff.can(permission)) {
    await recordDenial({
      userId: staff.userId,
      role: staff.role,
      action: "console.access_denied",
      permission,
    });
    notFound();
  }
  return staff;
}
