export const SUPPORT_TICKET_STATUSES = [
  "OPEN",
  "IN_REVIEW",
  "IN_PROGRESS",
  "WAITING_CUSTOMER",
  "RESOLVED",
  "CLOSED",
] as const;
export type SupportTicketStatus = (typeof SUPPORT_TICKET_STATUSES)[number];

export const SUPPORT_TICKET_STATUS_LABELS: Record<SupportTicketStatus, string> =
  {
    OPEN: "Abierto",
    IN_REVIEW: "En revisión",
    IN_PROGRESS: "En progreso",
    WAITING_CUSTOMER: "Esperando al cliente",
    RESOLVED: "Resuelto",
    CLOSED: "Cerrado",
  };

export const SUPPORT_TICKET_PRIORITIES = ["P1", "P2", "P3", "P4"] as const;
export type SupportTicketPriority = (typeof SUPPORT_TICKET_PRIORITIES)[number];

export const SUPPORT_TICKET_PRIORITY_LABELS: Record<
  SupportTicketPriority,
  string
> = {
  P1: "P1 · Crítica: la operación está detenida",
  P2: "P2 · Alta: algo importante no funciona",
  P3: "P3 · Media: hay una forma de seguir trabajando",
  P4: "P4 · Baja: duda o sugerencia",
};

export const SUPPORT_TICKET_PRIORITY_SHORT: Record<
  SupportTicketPriority,
  string
> = {
  P1: "P1 · Crítica",
  P2: "P2 · Alta",
  P3: "P3 · Media",
  P4: "P4 · Baja",
};

export const SUPPORT_TICKET_CATEGORIES = [
  "ACCESS",
  "INVENTORY",
  "PURCHASING",
  "PRODUCTION",
  "QUALITY",
  "BILLING",
  "OTHER",
] as const;
export type SupportTicketCategory = (typeof SUPPORT_TICKET_CATEGORIES)[number];

export const SUPPORT_TICKET_CATEGORY_LABELS: Record<
  SupportTicketCategory,
  string
> = {
  ACCESS: "Accesos y cuentas",
  INVENTORY: "Inventario",
  PURCHASING: "Compras",
  PRODUCTION: "Producción",
  QUALITY: "Calidad",
  BILLING: "Plan y pagos",
  OTHER: "Otro",
};

export type SupportTicketSide = "CLIENT" | "STAFF";

const STAFF_TARGETS: readonly SupportTicketStatus[] = [
  "IN_REVIEW",
  "IN_PROGRESS",
  "WAITING_CUSTOMER",
  "RESOLVED",
  "CLOSED",
];

const NOT_CLOSED: readonly SupportTicketStatus[] = [
  "OPEN",
  "IN_REVIEW",
  "IN_PROGRESS",
  "WAITING_CUSTOMER",
  "RESOLVED",
];

function staffMoves(
  from: SupportTicketStatus,
): Partial<Record<SupportTicketStatus, readonly SupportTicketSide[]>> {
  return Object.fromEntries(
    STAFF_TARGETS.filter((to) => to !== from).map((to) => [to, ["STAFF"]]),
  );
}

export const SUPPORT_TICKET_TRANSITIONS: Record<
  SupportTicketStatus,
  Partial<Record<SupportTicketStatus, readonly SupportTicketSide[]>>
> = {
  OPEN: { ...staffMoves("OPEN"), CLOSED: ["CLIENT", "STAFF"] },
  IN_REVIEW: { ...staffMoves("IN_REVIEW"), CLOSED: ["CLIENT", "STAFF"] },
  IN_PROGRESS: { ...staffMoves("IN_PROGRESS"), CLOSED: ["CLIENT", "STAFF"] },
  WAITING_CUSTOMER: {
    ...staffMoves("WAITING_CUSTOMER"),
    IN_PROGRESS: ["CLIENT", "STAFF"],
    CLOSED: ["CLIENT", "STAFF"],
  },
  RESOLVED: {
    ...staffMoves("RESOLVED"),
    IN_PROGRESS: ["CLIENT", "STAFF"],
    CLOSED: ["CLIENT", "STAFF"],
  },
  CLOSED: {},
};

export function canTransition(
  side: SupportTicketSide,
  from: SupportTicketStatus,
  to: SupportTicketStatus,
): boolean {
  return SUPPORT_TICKET_TRANSITIONS[from][to]?.includes(side) ?? false;
}

export function staffTargetsFrom(
  from: SupportTicketStatus,
): SupportTicketStatus[] {
  return SUPPORT_TICKET_STATUSES.filter((to) =>
    canTransition("STAFF", from, to),
  );
}

export function isOpenTicketStatus(status: SupportTicketStatus): boolean {
  return NOT_CLOSED.includes(status);
}

export function statusAfterClientReply(
  status: SupportTicketStatus,
): SupportTicketStatus {
  return status === "WAITING_CUSTOMER" || status === "RESOLVED"
    ? "IN_PROGRESS"
    : status;
}

export const NOTIFIED_STAFF_STATUSES: readonly SupportTicketStatus[] = [
  "WAITING_CUSTOMER",
  "RESOLVED",
  "CLOSED",
];

export function formatTicketNumber(number: number): string {
  return `TK-${String(number).padStart(4, "0")}`;
}

export const SUPPORT_ATTACHMENT_SCAN_LABELS = {
  PENDING: "En revisión de seguridad: todavía no se puede descargar",
  CLEAN: "Revisado",
  INFECTED: "Bloqueado: el archivo no pasó la revisión de seguridad",
  FAILED: "No se pudo revisar: no se puede descargar",
} as const;
export type SupportAttachmentScan = keyof typeof SUPPORT_ATTACHMENT_SCAN_LABELS;

export function canDownloadAttachment(scanStatus: unknown): boolean {
  return scanStatus === "CLEAN";
}

export function isSupportTicketStatus(
  value: unknown,
): value is SupportTicketStatus {
  return (
    typeof value === "string" &&
    (SUPPORT_TICKET_STATUSES as readonly string[]).includes(value)
  );
}

export function isSupportTicketPriority(
  value: unknown,
): value is SupportTicketPriority {
  return (
    typeof value === "string" &&
    (SUPPORT_TICKET_PRIORITIES as readonly string[]).includes(value)
  );
}

export function isSupportTicketCategory(
  value: unknown,
): value is SupportTicketCategory {
  return (
    typeof value === "string" &&
    (SUPPORT_TICKET_CATEGORIES as readonly string[]).includes(value)
  );
}
