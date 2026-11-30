/**
 * What each role of the platform staff may do in the internal console
 * (WMS-105, ADR 0096). This file is the only place that decides it: pages,
 * navigation and services ask `staffRoleCan`. Pure, no imports, so the
 * command line and the tests read the same table.
 *
 * Its own namespace (`console.*`): a permission of a company role never
 * means anything here, and the other way around (the test checks it).
 */

export const STAFF_ROLES = ["ADMIN", "SUPPORT", "BILLING", "VIEWER"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export const STAFF_ROLE_LABELS: Record<StaffRole, string> = {
  ADMIN: "Administración",
  SUPPORT: "Soporte",
  BILLING: "Cobranza",
  VIEWER: "Consulta",
};

export const STAFF_PERMISSIONS = {
  "console.dashboard.read": "Ver el inicio de la consola",
  "console.company.read":
    "Ver empresas: estado comercial, plan, módulos, cupos y vigencia",
  "console.company.contact.read": "Ver nombre y correo del titular",
  "console.plan.manage": "Asignar plan y módulos",
  "console.payment.read": "Ver pagos",
  "console.payment.record": "Registrar pagos",
  "console.payment.reverse": "Anular pagos",
  "console.demo.read": "Ver demostraciones",
  "console.demo.create": "Crear demostraciones",
  "console.support.enter": "Entrar a una empresa como soporte",
  "console.health.read": "Ver la salud de la instalación",
  "console.audit.read": "Ver la bitácora de plataforma",
  "console.staff.read": "Ver el personal y sus roles",
} as const;

export type StaffPermission = keyof typeof STAFF_PERMISSIONS;

export const ALL_STAFF_PERMISSIONS = Object.keys(
  STAFF_PERMISSIONS,
) as StaffPermission[];

/**
 * The matrix. VIEWER gets only what is listed (nothing by being staff);
 * SUPPORT never sees payments nor the titular's contact; BILLING never
 * enters a company nor reads the health of the installation.
 */
export const STAFF_ROLE_PERMISSIONS: Record<
  StaffRole,
  readonly StaffPermission[]
> = {
  ADMIN: ALL_STAFF_PERMISSIONS,
  SUPPORT: [
    "console.dashboard.read",
    "console.company.read",
    "console.support.enter",
    "console.health.read",
  ],
  BILLING: [
    "console.dashboard.read",
    "console.company.read",
    "console.company.contact.read",
    "console.plan.manage",
    "console.payment.read",
    "console.payment.record",
    "console.payment.reverse",
    "console.demo.read",
    "console.demo.create",
  ],
  VIEWER: [
    "console.dashboard.read",
    "console.company.read",
    "console.health.read",
  ],
};

/**
 * Operations that ask for the password and a two-step code again in the
 * same submission (ADR 0096). The confirmation lasts that one submission.
 */
export const CRITICAL_STAFF_PERMISSIONS: readonly StaffPermission[] = [
  "console.plan.manage",
  "console.payment.record",
  "console.payment.reverse",
];

export function isStaffRole(value: unknown): value is StaffRole {
  return (
    typeof value === "string" &&
    (STAFF_ROLES as readonly string[]).includes(value)
  );
}

export function isStaffPermission(value: unknown): value is StaffPermission {
  return typeof value === "string" && Object.hasOwn(STAFF_PERMISSIONS, value);
}

/** Deny by default: an unknown role or permission never passes. */
export function staffRoleCan(role: unknown, permission: unknown): boolean {
  if (!isStaffRole(role) || !isStaffPermission(permission)) return false;
  return STAFF_ROLE_PERMISSIONS[role].includes(permission);
}

export function isCriticalStaffPermission(
  permission: StaffPermission,
): boolean {
  return CRITICAL_STAFF_PERMISSIONS.includes(permission);
}
