export const KB_CATEGORIES = [
  "ACCESS",
  "INVENTORY",
  "PURCHASING",
  "PRODUCTION",
  "QUALITY",
  "BILLING",
  "INTEGRATIONS",
  "CONSOLE",
  "OTHER",
] as const;
export type KbCategory = (typeof KB_CATEGORIES)[number];

export const KB_CATEGORY_LABELS: Record<KbCategory, string> = {
  ACCESS: "Accesos y cuentas",
  INVENTORY: "Inventario",
  PURCHASING: "Compras",
  PRODUCTION: "Producción",
  QUALITY: "Calidad",
  BILLING: "Plan y pagos",
  INTEGRATIONS: "Integraciones (API y webhooks)",
  CONSOLE: "Operación de la consola",
  OTHER: "Otro",
};

export const KB_STATUSES = ["DRAFT", "PUBLISHED", "ARCHIVED"] as const;
export type KbStatus = (typeof KB_STATUSES)[number];

export const KB_STATUS_LABELS: Record<KbStatus, string> = {
  DRAFT: "Borrador",
  PUBLISHED: "Publicado",
  ARCHIVED: "Archivado",
};

export const KB_TITLE_MIN = 3;
export const KB_TITLE_MAX = 160;
export const KB_BODY_MAX = 20000;
export const KB_REASON_MAX = 300;
export const KB_KEY_MAX = 80;
export const KB_SEARCH_MAX = 100;
export const KB_SEARCH_WORDS = 6;
export const KB_SEARCH_LIMIT_MAX = 20;
export const KB_PAGE_SIZE = 25;
export const KB_FIRST_PUBLICATION = "Primera publicación";

export function isKbCategory(value: unknown): value is KbCategory {
  return (
    typeof value === "string" &&
    (KB_CATEGORIES as readonly string[]).includes(value)
  );
}

export function isKbStatus(value: unknown): value is KbStatus {
  return (
    typeof value === "string" &&
    (KB_STATUSES as readonly string[]).includes(value)
  );
}

const KEY_BASE_MAX = KB_KEY_MAX - 4;

export function articleKeyBase(title: string): string {
  const plain = String(title ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const cut =
    plain.length <= KEY_BASE_MAX
      ? plain
      : plain.slice(0, KEY_BASE_MAX).replace(/-[^-]*$/, "") ||
        plain.slice(0, KEY_BASE_MAX);
  const trimmed = cut.replace(/-+$/g, "");
  return trimmed.length >= 3 ? trimmed : "articulo";
}

export function articleKeyCandidate(base: string, attempt: number): string {
  return attempt <= 1 ? base : `${base}-${attempt}`;
}

export function searchWords(text: unknown): string[] {
  const clean = String(text ?? "")
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, KB_SEARCH_MAX)
    .trim();
  if (clean === "") return [];
  return [...new Set(clean.split(" "))].slice(0, KB_SEARCH_WORDS);
}

export function likeLiteral(term: string): string {
  return term.replace(/[\\%_]/g, "\\$&");
}
