import "server-only";
import { recordPlatformEventSafely } from "@/platform/audit";
import {
  getEntitlements,
  getQuotaUsage,
  invalidateEntitlements,
} from "@/platform/entitlements";
import {
  assertStaffPermission,
  requestTrace,
  staffMay,
} from "@/platform/staff";
import { db } from "@/server";
import { RENEWAL_NOTICE_DAYS } from "./validity";
export const COMPANY_STATES = [
  "vigente",
  "por_vencer",
  "vencida",
  "sin_plan",
  "demostracion",
  "soporte",
] as const;
export type CompanyState = (typeof COMPANY_STATES)[number];
export const COMPANY_STATE_LABELS: Record<CompanyState, string> = {
  vigente: "Con plan vigente",
  por_vencer: "Por vencer",
  vencida: "Vencidas",
  sin_plan: "Sin plan",
  demostracion: "Demostraciones",
  soporte: "Con soporte abierto",
};
export function isCompanyState(value: unknown): value is CompanyState {
  return (
    typeof value === "string" &&
    (COMPANY_STATES as readonly string[]).includes(value)
  );
}
const DAY_MS = 86400000;
const MEXICO_OFFSET_MS = 6 * 60 * 60 * 1000;
export function renewalWindowEnd(now: Date): Date {
  const startOfToday =
    Math.floor((now.getTime() - MEXICO_OFFSET_MS) / DAY_MS) * DAY_MS +
    MEXICO_OFFSET_MS;
  return new Date(startOfToday + (RENEWAL_NOTICE_DAYS + 1) * DAY_MS);
}
const PLAN = { kind: "LIMIT" as const, key: "active_products" };
export function companyStateWhere(state: CompanyState, now: Date) {
  switch (state) {
    case "vigente":
      return {
        isDemo: false,
        entitlements: {
          some: {
            ...PLAN,
            OR: [{ validUntil: null }, { validUntil: { gt: now } }],
          },
        },
      };
    case "por_vencer":
      return {
        isDemo: false,
        entitlements: {
          some: {
            ...PLAN,
            validUntil: { gt: now, lt: renewalWindowEnd(now) },
          },
        },
      };
    case "vencida":
      return {
        isDemo: false,
        entitlements: { some: { ...PLAN, validUntil: { lte: now } } },
      };
    case "sin_plan":
      return { isDemo: false, entitlements: { none: PLAN } };
    case "demostracion":
      return { isDemo: true };
    case "soporte":
      return {
        supportAccesses: {
          some: { revokedAt: null, expiresAt: { gt: now } },
        },
      };
  }
}
export type CompanySummary = {
  id: string;
  name: string;
  ownerName: string | null;
  ownerEmail: string | null;
  createdAt: Date;
  isDemo: boolean;
  planEnd: Date | null | undefined;
};
export const COMPANIES_PAGE_SIZE = 25;
export const COMPANY_SORTS = ["recientes", "antiguas", "nombre"] as const;
export type CompanySort = (typeof COMPANY_SORTS)[number];

export function isCompanySort(value: unknown): value is CompanySort {
  return (
    typeof value === "string" &&
    (COMPANY_SORTS as readonly string[]).includes(value)
  );
}

export type CompanyListOptions = {
  search?: string;
  state?: CompanyState | null;
  module?: string | null;
  sort?: CompanySort | null;
  page?: number;
};

const literal = (term: string) => term.replace(/[\\%_]/g, "\\$&");

const COMPANY_SEARCH_WORDS = 6;

function companyListWhere(
  options: CompanyListOptions,
  seesContact: boolean,
  now: Date,
) {
  const words = (options.search ?? "")
    .slice(0, 120)
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, COMPANY_SEARCH_WORDS)
    .map(literal);
  const moduleId = options.module ? String(options.module).slice(0, 40) : null;
  return {
    AND: [
      ...words.map((word) =>
        seesContact
          ? {
              OR: [
                { name: { contains: word } },
                { owner: { email: { contains: word.toLowerCase() } } },
              ],
            }
          : { name: { contains: word } },
      ),
      options.state ? companyStateWhere(options.state, now) : {},
      moduleId
        ? {
            entitlements: {
              some: {
                kind: "MODULE" as const,
                key: moduleId,
                validFrom: { lte: now },
                OR: [{ validUntil: null }, { validUntil: { gt: now } }],
              },
            },
          }
        : {},
    ],
  };
}

function companyListOrder(sort: CompanySort | null | undefined) {
  if (sort === "nombre")
    return [{ name: "asc" as const }, { id: "asc" as const }];
  if (sort === "antiguas") {
    return [{ createdAt: "asc" as const }, { id: "asc" as const }];
  }
  return [{ createdAt: "desc" as const }, { id: "desc" as const }];
}

const companyRowSelect = {
  id: true,
  name: true,
  createdAt: true,
  isDemo: true,
  owner: { select: { name: true, email: true } },
  entitlements: { where: PLAN, select: { validUntil: true }, take: 1 },
} as const;

function summaryOf(
  row: {
    id: string;
    name: string;
    createdAt: Date;
    isDemo: boolean;
    owner: { name: string; email: string };
    entitlements: { validUntil: Date | null }[];
  },
  seesContact: boolean,
): CompanySummary {
  return {
    id: row.id,
    name: row.name,
    ownerName: seesContact ? row.owner.name : null,
    ownerEmail: seesContact ? row.owner.email : null,
    createdAt: row.createdAt,
    isDemo: row.isDemo,
    planEnd:
      row.entitlements.length === 0
        ? undefined
        : (row.entitlements[0]!.validUntil ?? null),
  };
}

export async function listCompaniesForStaff(
  viewerUserId: string,
  options: CompanyListOptions = {},
): Promise<{
  rows: CompanySummary[];
  total: number;
  page: number;
  pages: number;
  seesContact: boolean;
}> {
  const empty = { rows: [], total: 0, page: 1, pages: 1, seesContact: false };
  if (!(await assertStaffPermission(viewerUserId, "console.company.read"))) {
    return empty;
  }
  const seesContact = await staffMay(
    viewerUserId,
    "console.company.contact.read",
  );
  const where = companyListWhere(options, seesContact, new Date());
  const total = await db.organization.count({ where });
  const pages = Math.max(1, Math.ceil(total / COMPANIES_PAGE_SIZE));
  const page = Math.min(Math.max(1, Math.floor(options.page ?? 1)), pages);
  const rows = await db.organization.findMany({
    where,
    orderBy: companyListOrder(options.sort),
    skip: (page - 1) * COMPANIES_PAGE_SIZE,
    take: COMPANIES_PAGE_SIZE,
    select: companyRowSelect,
  });
  return {
    total,
    page,
    pages,
    seesContact,
    rows: rows.map((row) => summaryOf(row, seesContact)),
  };
}

export const COMPANIES_EXPORT_MAX = 5000;

export async function exportCompaniesForStaff(
  viewerUserId: string,
  options: CompanyListOptions,
): Promise<
  | { ok: true; table: string[][]; rows: number; truncated: boolean }
  | { ok: false }
> {
  const staff = await assertStaffPermission(
    viewerUserId,
    "console.company.export",
    { action: "companies.export" },
  );
  if (!staff) return { ok: false };
  const seesContact = await staffMay(
    viewerUserId,
    "console.company.contact.read",
  );
  const now = new Date();
  const rows = await db.organization.findMany({
    where: companyListWhere(options, seesContact, now),
    orderBy: companyListOrder(options.sort),
    take: COMPANIES_EXPORT_MAX + 1,
    select: companyRowSelect,
  });
  const truncated = rows.length > COMPANIES_EXPORT_MAX;
  const kept = rows
    .slice(0, COMPANIES_EXPORT_MAX)
    .map((row) => summaryOf(row, seesContact));
  const header = [
    "Empresa",
    "Identificador",
    "Demostración",
    "Fin del plan",
    "Creada",
    ...(seesContact ? ["Titular", "Correo del titular"] : []),
  ];
  const table = [
    header,
    ...kept.map((row) => [
      row.name,
      row.id,
      row.isDemo ? "Sí" : "No",
      row.planEnd === undefined
        ? "Sin plan"
        : row.planEnd === null
          ? "Sin fecha de término"
          : row.planEnd.toISOString().slice(0, 10),
      row.createdAt.toISOString().slice(0, 10),
      ...(seesContact ? [row.ownerName ?? "", row.ownerEmail ?? ""] : []),
    ]),
  ];
  const trace = await requestTrace();
  await recordPlatformEventSafely({
    actorUserId: viewerUserId,
    actorRole: staff.role,
    action: "console.companies_exported",
    outcome: "SUCCESS",
    correlationId: trace.correlationId,
    ipAddress: trace.ip,
    metadata: {
      filas: kept.length,
      estado: options.state ?? null,
      modulo: options.module ?? null,
      conContacto: seesContact,
      incompleta: truncated,
    },
  });
  return { ok: true, table, rows: kept.length, truncated };
}

export type ConsoleOverview = Record<CompanyState, number> & {
  total: number;
  countedAt: Date;
};
export async function getConsoleOverview(
  viewerUserId: string,
): Promise<ConsoleOverview | null> {
  if (!(await assertStaffPermission(viewerUserId, "console.company.read"))) {
    return null;
  }
  const now = new Date();
  const [total, ...counts] = await Promise.all([
    db.organization.count(),
    ...COMPANY_STATES.map((state) =>
      db.organization.count({ where: companyStateWhere(state, now) }),
    ),
  ]);
  const byState = Object.fromEntries(
    COMPANY_STATES.map((state, index) => [state, counts[index] ?? 0]),
  ) as Record<CompanyState, number>;
  return { ...byState, total: total ?? 0, countedAt: now };
}
export type CompanyPlan = Omit<CompanySummary, "planEnd"> & {
  modules: string[];
  productLimit: number | null;
  productsUsed: number;
  users: number | null;
  facilities: number | null;
  storageGb: number;
  storageUsedKib: number;
  activeMembers: number;
  validUntil: Date | null;
  endedAt: Date | null;
};
export async function getCompanyPlan(
  viewerUserId: string,
  organizationId: string,
): Promise<CompanyPlan | null> {
  const id = String(organizationId).slice(0, 36);
  const staff = await assertStaffPermission(
    viewerUserId,
    "console.company.read",
    { organizationId: id },
  );
  if (!staff) return null;
  const row = await db.organization.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      createdAt: true,
      isDemo: true,
      owner: { select: { name: true, email: true } },
    },
  });
  if (!row) return null;
  const seesContact = await staffMay(
    viewerUserId,
    "console.company.contact.read",
  );
  const trace = await requestTrace();
  await recordPlatformEventSafely({
    actorUserId: viewerUserId,
    actorRole: staff.role,
    action: "console.company_viewed",
    outcome: "SUCCESS",
    organizationId: row.id,
    target: { type: "organization", id: row.id },
    correlationId: trace.correlationId,
    ipAddress: trace.ip,
  });
  invalidateEntitlements(row.id);
  const now = new Date();
  const [entitlements, products, activeMembers, ends, plan, storage] =
    await Promise.all([
      getEntitlements(row.id),
      getQuotaUsage(row.id, "active_products"),
      db.membership.count({
        where: { organizationId: row.id, status: "ACTIVE" },
      }),
      db.entitlement.findFirst({
        where: {
          organizationId: row.id,
          validFrom: { lte: now },
          validUntil: { gt: now },
        },
        orderBy: { validUntil: "asc" },
        select: { validUntil: true },
      }),
      db.entitlement.findFirst({
        where: { organizationId: row.id, ...PLAN },
        select: { validUntil: true },
      }),
      getQuotaUsage(row.id, "file_storage_kib"),
    ]);
  const planEnd = plan?.validUntil ?? null;
  return {
    id: row.id,
    name: row.name,
    ownerName: seesContact ? row.owner.name : null,
    ownerEmail: seesContact ? row.owner.email : null,
    createdAt: row.createdAt,
    isDemo: row.isDemo,
    modules: [...entitlements.grantedModules],
    productLimit: entitlements.limit("active_products"),
    productsUsed: products.used + products.reserved,
    users: entitlements.limit("users"),
    facilities: entitlements.limit("facilities"),
    storageGb: (storage.limit ?? 0) / (1024 * 1024),
    storageUsedKib: storage.used + storage.reserved,
    activeMembers,
    validUntil: ends?.validUntil ?? null,
    endedAt: planEnd !== null && planEnd <= now ? planEnd : null,
  };
}
