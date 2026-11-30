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

/**
 * Companies as the internal console sees them (MOD-09, WMS-105, ADR 0096):
 * their commercial state, never their business data. All companies share
 * one installation; "state" here is the plan, not a server.
 *
 * The plan of a company is its `active_products` limit (provisioning always
 * writes it; one row per company): no row = no plan; no end or an end in
 * the future = in force; an end in the past = ended (read-only, MOD-11).
 */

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

const DAY_MS = 86_400_000;
const MEXICO_OFFSET_MS = 6 * 60 * 60 * 1000;

/**
 * First instant after the warning window: the start (central Mexico, UTC-6
 * without daylight saving) of the day after the 15th day from today. A plan
 * ending before it is "por vencer", as `renewalDaysLeft` counts.
 */
export function renewalWindowEnd(now: Date): Date {
  const startOfToday =
    Math.floor((now.getTime() - MEXICO_OFFSET_MS) / DAY_MS) * DAY_MS +
    MEXICO_OFFSET_MS;
  return new Date(startOfToday + (RENEWAL_NOTICE_DAYS + 1) * DAY_MS);
}

const PLAN = { kind: "LIMIT" as const, key: "active_products" };

/**
 * The one condition of each state: the dashboard counts with it and the
 * list filters with it, so a number always opens exactly its companies.
 */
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
  /** Only for staff with `console.company.contact.read`; null otherwise. */
  ownerName: string | null;
  ownerEmail: string | null;
  createdAt: Date;
  /** Demonstration company (WMS-44). */
  isDemo: boolean;
  /** End of the plan; null with no end; undefined without a plan. */
  planEnd: Date | null | undefined;
};

export const COMPANIES_PAGE_SIZE = 25;

/**
 * Companies for the console, newest first, paged in the database. The
 * search covers the name; the titular's email only for staff who may see
 * it (a support or viewer role cannot find a company by a person's email).
 */
export async function listCompaniesForStaff(
  viewerUserId: string,
  options: { search?: string; state?: CompanyState | null; page?: number } = {},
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
  const now = new Date();
  const text = (options.search ?? "").trim().slice(0, 120);
  const where = {
    AND: [
      text
        ? seesContact
          ? {
              OR: [
                { name: { contains: text } },
                { owner: { email: { contains: text.toLowerCase() } } },
              ],
            }
          : { name: { contains: text } }
        : {},
      options.state ? companyStateWhere(options.state, now) : {},
    ],
  };
  const total = await db.organization.count({ where });
  const pages = Math.max(1, Math.ceil(total / COMPANIES_PAGE_SIZE));
  const page = Math.min(Math.max(1, Math.floor(options.page ?? 1)), pages);
  const rows = await db.organization.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * COMPANIES_PAGE_SIZE,
    take: COMPANIES_PAGE_SIZE,
    select: {
      id: true,
      name: true,
      createdAt: true,
      isDemo: true,
      owner: { select: { name: true, email: true } },
      entitlements: { where: PLAN, select: { validUntil: true }, take: 1 },
    },
  });
  return {
    total,
    page,
    pages,
    seesContact,
    rows: rows.map((row) => ({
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
    })),
  };
}

export type ConsoleOverview = Record<CompanyState, number> & {
  total: number;
  /** When it was counted: the dashboard says so. */
  countedAt: Date;
};

/** Counts of the dashboard, with the same conditions as the list. */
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
  /** Warehouses the plan includes; null when it does not say (1). */
  facilities: number | null;
  /** GB of files the plan includes (the default when it does not say). */
  storageGb: number;
  /** KiB of files kept now. */
  storageUsedKib: number;
  activeMembers: number;
  /** Earliest end date among what is in force; null = no end date. */
  validUntil: Date | null;
  /** When the plan already ended (read-only), its end; null otherwise. */
  endedAt: Date | null;
};

/**
 * Current plan of one company, for the console. Null if it does not exist
 * or the viewer may not see companies. Opening it is logged in the platform
 * audit log (who of the staff looked at which company, ADR 0096).
 */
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
    modules: [...entitlements.modules],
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
