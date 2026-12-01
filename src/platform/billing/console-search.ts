import "server-only";

import { assertStaffPermission, staffRoleCan } from "@/platform/staff";
import { db } from "@/server";

export type ConsoleTextQuery = { text: string; words: readonly string[] };

export type ConsoleSearchRow = {
  id: string;
  title: string;
  detail: string | null;
  href: string;
  exact: boolean;
};

const literal = (term: string) => term.replace(/[\\%_]/g, "\\$&");

const folded = (value: string) => value.toLocaleLowerCase("es-MX");

const ORGANIZATION_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const TAKE_MAX = 21;

const idPath = (value: string) =>
  String(value)
    .replace(/[^0-9a-f-]/gi, "")
    .slice(0, 36);

function bounded(query: ConsoleTextQuery, take: number) {
  const text = String(query.text ?? "").slice(0, 120);
  const words = (query.words ?? [])
    .slice(0, 6)
    .map((word) => String(word).slice(0, 100))
    .filter(Boolean);
  return {
    text,
    words,
    take: Math.min(Math.max(1, Math.floor(take)), TAKE_MAX),
  };
}

export async function searchCompaniesForStaff(
  viewerUserId: string,
  query: ConsoleTextQuery,
  take: number,
): Promise<ConsoleSearchRow[]> {
  const member = await assertStaffPermission(
    viewerUserId,
    "console.company.read",
    { action: "console.search" },
  );
  if (!member) return [];
  const asked = bounded(query, take);
  if (asked.words.length === 0) return [];
  const seesContact = staffRoleCan(member.role, "console.company.contact.read");
  const byWords = asked.words.map((word) => {
    const term = literal(word);
    return seesContact
      ? {
          OR: [
            { name: { contains: term } },
            { owner: { email: { contains: folded(term) } } },
          ],
        }
      : { name: { contains: term } };
  });
  const text = folded(asked.text);
  const rows = await db.organization.findMany({
    where: ORGANIZATION_ID.test(asked.text)
      ? { OR: [{ AND: byWords }, { id: text }] }
      : { AND: byWords },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    take: asked.take,
    select: {
      id: true,
      name: true,
      isDemo: true,
      owner: { select: { email: true } },
    },
  });
  const hits = rows.map((row): ConsoleSearchRow => {
    const email = seesContact ? row.owner.email : null;
    const exact =
      folded(row.name) === text ||
      row.id === text ||
      (email !== null && folded(email) === text);
    const detail = [row.isDemo ? "Demostración" : null, email]
      .filter((part): part is string => Boolean(part))
      .join(" · ");
    return {
      id: row.id,
      title: row.name,
      detail: detail || null,
      href: `/interno/empresas/${idPath(row.id)}`,
      exact,
    };
  });
  return [
    ...hits.filter((hit) => hit.exact),
    ...hits.filter((hit) => !hit.exact),
  ];
}

const DEMO_STATUS_LABELS = {
  PREPARING: "Preparando",
  READY: "Lista",
  FAILED: "No se pudo preparar",
} as const;

export async function searchDemosForStaff(
  viewerUserId: string,
  query: ConsoleTextQuery,
  take: number,
): Promise<ConsoleSearchRow[]> {
  const member = await assertStaffPermission(
    viewerUserId,
    "console.demo.read",
    { action: "console.search" },
  );
  if (!member) return [];
  const asked = bounded(query, take);
  if (asked.words.length === 0) return [];
  const now = new Date();
  const rows = await db.demoCompany.findMany({
    where: {
      AND: asked.words.map((word) => ({
        organization: { name: { contains: literal(word) } },
      })),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: asked.take,
    select: {
      organizationId: true,
      status: true,
      organization: {
        select: {
          name: true,
          entitlements: {
            where: { kind: "LIMIT", key: "active_products" },
            select: { validUntil: true },
            take: 1,
          },
        },
      },
    },
  });
  return rows.map((row): ConsoleSearchRow => {
    const validUntil = row.organization.entitlements[0]?.validUntil ?? null;
    const expired =
      row.status === "READY" && validUntil !== null && validUntil <= now;
    return {
      id: row.organizationId,
      title: row.organization.name,
      detail: expired
        ? "Vencida (solo lectura)"
        : DEMO_STATUS_LABELS[row.status],
      href: `/interno/demostraciones/${idPath(row.organizationId)}`,
      exact: false,
    };
  });
}
