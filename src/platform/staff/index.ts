// Public API of platform/staff: roles and permissions of the platform staff
// in the internal console (WMS-105, ADR 0096).
export { requireStaff } from "./guard";
export type { StaffContext } from "./guard";
export {
  DENIAL_REPEAT_MS,
  assertStaffPermission,
  getStaffMember,
  isPlatformStaff,
  listPlatformLog,
  listStaff,
  recordDenial,
  staffMay,
} from "./members";
export type { StaffListRow, StaffMember } from "./members";
export {
  ALL_STAFF_PERMISSIONS,
  CRITICAL_STAFF_PERMISSIONS,
  STAFF_PERMISSIONS,
  STAFF_ROLES,
  STAFF_ROLE_LABELS,
  STAFF_ROLE_PERMISSIONS,
  isCriticalStaffPermission,
  isStaffPermission,
  isStaffRole,
  staffRoleCan,
} from "./permissions";
export type { StaffPermission, StaffRole } from "./permissions";
export { confirmStaffAction } from "./step-up";
export { requestTrace } from "./trace";
