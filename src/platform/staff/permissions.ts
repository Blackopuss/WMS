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
  "console.company.config.read": "Ver la configuración de una empresa",
  "console.company.history.read":
    "Ver el historial administrativo de una empresa",
  "console.company.export": "Descargar la lista de empresas",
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
  "console.ticket.read": "Ver los tickets de soporte de todas las empresas",
  "console.ticket.manage":
    "Atender tickets: responder, notas internas, estado, prioridad, asignación y tiempo",
  "console.kb.read": "Ver los artículos publicados de la base de conocimiento",
  "console.kb.manage":
    "Escribir, publicar, editar, archivar y restaurar artículos de la base de conocimiento",
  "console.sla.read":
    "Ver plantillas de SLA, contratos de soporte y su medición",
  "console.sla.manage":
    "Crear y editar plantillas de SLA y contratos de soporte",
} as const;
export type StaffPermission = keyof typeof STAFF_PERMISSIONS;
export const ALL_STAFF_PERMISSIONS = Object.keys(
  STAFF_PERMISSIONS,
) as StaffPermission[];
export const STAFF_ROLE_PERMISSIONS: Record<
  StaffRole,
  readonly StaffPermission[]
> = {
  ADMIN: ALL_STAFF_PERMISSIONS,
  SUPPORT: [
    "console.dashboard.read",
    "console.company.read",
    "console.company.config.read",
    "console.company.history.read",
    "console.support.enter",
    "console.health.read",
    "console.ticket.read",
    "console.ticket.manage",
    "console.kb.read",
    "console.kb.manage",
    "console.sla.read",
  ],
  BILLING: [
    "console.dashboard.read",
    "console.company.read",
    "console.company.contact.read",
    "console.company.history.read",
    "console.company.export",
    "console.plan.manage",
    "console.payment.read",
    "console.payment.record",
    "console.payment.reverse",
    "console.demo.read",
    "console.demo.create",
    "console.kb.read",
    "console.sla.read",
    "console.sla.manage",
  ],
  VIEWER: [
    "console.dashboard.read",
    "console.company.read",
    "console.health.read",
    "console.kb.read",
  ],
};
export const CRITICAL_STAFF_PERMISSIONS: readonly StaffPermission[] = [
  "console.plan.manage",
  "console.payment.record",
  "console.payment.reverse",
  "console.demo.create",
  "console.sla.manage",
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
export function staffRoleCan(role: unknown, permission: unknown): boolean {
  if (!isStaffRole(role) || !isStaffPermission(permission)) return false;
  return STAFF_ROLE_PERMISSIONS[role].includes(permission);
}
export function isCriticalStaffPermission(
  permission: StaffPermission,
): boolean {
  return CRITICAL_STAFF_PERMISSIONS.includes(permission);
}
