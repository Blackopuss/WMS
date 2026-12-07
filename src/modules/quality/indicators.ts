import "server-only";

import { dec, type Decimal } from "@/lib";
import {
  companyTimeZone,
  dayOf,
  formatStock,
  previousPeriod,
  resolvePeriod,
  shareOf,
  timeFigures,
  windowOf,
  type InventoryActor,
  type KpiPeriod,
  NO_PRODUCED_ORIGIN,
  type ProducedOrigin,
} from "@/modules/inventory";
import { loadScope } from "@/platform/authorization";
import {
  assertModulePermission,
  assertModuleReadable,
} from "@/platform/billing";
import {
  activeFacilityOf,
  facilityInScope,
  isLimited,
  locationScopeWhere,
  type LocationScopeWhere,
} from "@/platform/locations";
import { forOrganization } from "@/server";

import {
  INSPECTION_ORIGIN_KINDS,
  ORIGIN_KIND_LABELS,
  type InspectionOriginKind,
} from "./inspection-rules";

export const QUALITY_KPI_ROWS_MAX = 10_000;
export const QUALITY_KPI_TOP = 20;
export const QUALITY_KPI_DEFECTS_MAX = 500;

type Client = ReturnType<typeof forOrganization>;
type Range = { gte: Date; lt: Date };

type InspectionPlace = { facilityId: string; location?: LocationScopeWhere };

export type QualityKpiTimes = {
  count: number;
  medianMs: number | null;
  p90Ms: number | null;
};

export type QualityKpiOriginRow = {
  origin: InspectionOriginKind;
  label: string;
  decided: number;
  firstPass: number;
  firstPassShare: string | null;
};

export type QualityKpiHeadline = {
  decided: number;
  firstPass: number;
  firstPassShare: string | null;
  withDefects: number;
  startToDecision: QualityKpiTimes;
  reportToDecision: QualityKpiTimes;
  byOrigin: QualityKpiOriginRow[];
  truncated: boolean;
};

export type QualityKpiProductRow = {
  productId: string;
  name: string;
  sku: string;
  decided: number;
  expectedText: string;
  approvedText: string;
  notApprovedText: string;
  approvedShare: string | null;
};

export type QualityKpiDefectRow = {
  defectId: string;
  name: string;
  archived: boolean;
  inspections: number;
};

export type QualityIndicators = {
  period: KpiPeriod;
  facility: { id: string; name: string };
  facilities: { id: string; name: string }[];
  headline: QualityKpiHeadline;
  previous?: QualityKpiHeadline & { period: KpiPeriod };
  products: QualityKpiProductRow[];
  defects: QualityKpiDefectRow[];
  open: { count: number; oldestAt: Date | null };
  truncated: boolean;
};

const num = (value: { toString(): string } | null | undefined) =>
  dec(value ? value.toString() : "0");

const id36 = (value: unknown) =>
  typeof value === "string" && value ? value.slice(0, 36) : null;

const NOT_APPROVED = {
  OR: [{ kind: "MISSING" as const }, { status: { not: "AVAILABLE" as const } }],
};

function decidedWhere(place: InspectionPlace, range: Range) {
  return { ...place, state: "DECIDED" as const, decidedAt: range };
}

function rangeOf(period: KpiPeriod, timeZone: string): Range {
  const start = windowOf(period.from, timeZone);
  const end = windowOf(period.next, timeZone);
  if (!start || !end) throw new Error("Unreadable period");
  return { gte: start.range.gte, lt: end.range.gte };
}

async function headlineOf(
  produced: ProducedOrigin,
  client: Client,
  place: InspectionPlace,
  range: Range,
): Promise<QualityKpiHeadline> {
  const where = decidedWhere(place, range);
  const [decided, clean, withDefects, rows] = await Promise.all([
    client.qualityInspection.groupBy({
      by: ["origin"],
      where,
      _count: { _all: true },
      orderBy: { origin: "asc" },
    }),
    client.qualityInspection.groupBy({
      by: ["origin"],
      where: { ...where, results: { none: NOT_APPROVED } },
      _count: { _all: true },
      orderBy: { origin: "asc" },
    }),
    client.qualityInspection.count({
      where: { ...where, defects: { some: {} } },
    }),
    client.qualityInspection.findMany({
      where,
      orderBy: [{ decidedAt: "desc" }, { id: "desc" }],
      take: QUALITY_KPI_ROWS_MAX + 1,
      select: {
        createdAt: true,
        decidedAt: true,
        productionReportLineId: true,
      },
    }),
  ]);
  const decidedOf = new Map(
    decided.map((row) => [row.origin, row._count._all]),
  );
  const cleanOf = new Map(clean.map((row) => [row.origin, row._count._all]));
  const byOrigin: QualityKpiOriginRow[] = INSPECTION_ORIGIN_KINDS.map(
    (origin) => {
      const count = decidedOf.get(origin) ?? 0;
      const pass = cleanOf.get(origin) ?? 0;
      return {
        origin,
        label: ORIGIN_KIND_LABELS[origin],
        decided: count,
        firstPass: pass,
        firstPassShare: shareOf(pass, count),
      };
    },
  ).filter((row) => row.decided > 0);
  const total = byOrigin.reduce((sum, row) => sum + row.decided, 0);
  const pass = byOrigin.reduce((sum, row) => sum + row.firstPass, 0);
  const start: number[] = [];
  const report: number[] = [];
  const shown = rows.slice(0, QUALITY_KPI_ROWS_MAX);
  const reportedAt = await produced.reportedAtOf(
    client,
    shown.flatMap((row) =>
      row.productionReportLineId ? [row.productionReportLineId] : [],
    ),
  );
  for (const row of shown) {
    if (!row.decidedAt) continue;
    start.push(row.decidedAt.getTime() - row.createdAt.getTime());
    const reported = row.productionReportLineId
      ? reportedAt.get(row.productionReportLineId)
      : undefined;
    if (reported) report.push(row.decidedAt.getTime() - reported.getTime());
  }
  return {
    decided: total,
    firstPass: pass,
    firstPassShare: shareOf(pass, total),
    withDefects,
    startToDecision: timeFigures(start),
    reportToDecision: timeFigures(report),
    byOrigin,
    truncated: rows.length > QUALITY_KPI_ROWS_MAX,
  };
}

export async function getQualityIndicators(
  actor: InventoryActor,
  options: {
    preset?: unknown;
    from?: unknown;
    to?: unknown;
    facilityId?: unknown;
    compare?: boolean;
    now?: Date;
  } = {},
  produced: ProducedOrigin = NO_PRODUCED_ORIGIN,
): Promise<QualityIndicators> {
  await assertModulePermission(
    actor.organizationId,
    actor.userId,
    "analytics.quality.read",
  );
  await assertModuleReadable(actor.organizationId, "quality");
  const client = forOrganization(actor.organizationId);
  const [timeZone, active, scope, scoped, allFacilities] = await Promise.all([
    companyTimeZone(client),
    activeFacilityOf(client, actor.userId),
    loadScope(client, actor.userId),
    locationScopeWhere(client, actor.userId),
    client.facility.findMany({
      where: { archivedAt: null },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      select: { id: true, name: true },
    }),
  ]);
  const facilities = allFacilities.filter((f) => facilityInScope(scope, f.id));
  const asked = id36(options.facilityId);
  const facility = facilities.find((f) => f.id === asked) ?? {
    id: active.id,
    name: active.name,
  };
  const today = dayOf(options.now ?? new Date(), timeZone);
  const period = resolvePeriod(today, {
    preset: options.preset,
    from: options.from,
    to: options.to,
  });
  const range = rangeOf(period, timeZone);
  const place: InspectionPlace = {
    facilityId: facility.id,
    ...(isLimited(scoped) ? { location: scoped } : {}),
  };
  const where = decidedWhere(place, range);
  const previous = previousPeriod(period);

  const [current, before, byProduct, results, defectGroups, open] =
    await Promise.all([
      headlineOf(produced, client, place, range),
      options.compare === false
        ? null
        : headlineOf(produced, client, place, rangeOf(previous, timeZone)),
      client.qualityInspection.groupBy({
        by: ["productId"],
        where,
        _count: { _all: true },
        _sum: { expectedQuantity: true },
        orderBy: { productId: "asc" },
        take: QUALITY_KPI_ROWS_MAX + 1,
      }),
      client.qualityInspectionResult.findMany({
        where: { inspection: where },
        orderBy: { id: "asc" },
        take: QUALITY_KPI_ROWS_MAX + 1,
        select: {
          kind: true,
          status: true,
          quantity: true,
          inspection: { select: { productId: true } },
        },
      }),
      client.qualityInspectionDefect.groupBy({
        by: ["defectId"],
        where: { inspection: where },
        _count: { _all: true },
        orderBy: { defectId: "asc" },
        take: QUALITY_KPI_DEFECTS_MAX + 1,
      }),
      client.qualityInspection.aggregate({
        where: { ...place, state: "OPEN" },
        _count: { _all: true },
        _min: { createdAt: true },
      }),
    ]);
  const truncated =
    current.truncated ||
    (before?.truncated ?? false) ||
    byProduct.length > QUALITY_KPI_ROWS_MAX ||
    results.length > QUALITY_KPI_ROWS_MAX ||
    defectGroups.length > QUALITY_KPI_DEFECTS_MAX;
  const productGroups = byProduct.slice(0, QUALITY_KPI_ROWS_MAX);
  const defectRows = defectGroups.slice(0, QUALITY_KPI_DEFECTS_MAX);

  const [products, defects] = await Promise.all([
    productGroups.length > 0
      ? client.product.findMany({
          where: { id: { in: productGroups.map((row) => row.productId) } },
          select: { id: true, name: true, sku: true, unitCode: true },
        })
      : [],
    defectRows.length > 0
      ? client.qualityDefect.findMany({
          where: { id: { in: defectRows.map((row) => row.defectId) } },
          select: { id: true, name: true, archivedAt: true },
        })
      : [],
  ]);
  const productOf = new Map(products.map((p) => [p.id, p]));
  const outcome = new Map<string, { approved: Decimal; other: Decimal }>();
  for (const result of results.slice(0, QUALITY_KPI_ROWS_MAX)) {
    const id = result.inspection.productId;
    const at = outcome.get(id) ?? { approved: dec(0), other: dec(0) };
    if (result.kind === "OUTCOME" && result.status === "AVAILABLE") {
      at.approved = at.approved.plus(num(result.quantity));
    } else {
      at.other = at.other.plus(num(result.quantity));
    }
    outcome.set(id, at);
  }
  const productRows: QualityKpiProductRow[] = productGroups
    .filter((row) => productOf.has(row.productId))
    .map((row) => {
      const product = productOf.get(row.productId)!;
      const at = outcome.get(row.productId) ?? {
        approved: dec(0),
        other: dec(0),
      };
      const text = (value: Decimal) =>
        formatStock(value.toDecimalPlaces(3).toString(), product.unitCode);
      const whole = at.approved.plus(at.other);
      return {
        productId: row.productId,
        name: product.name,
        sku: product.sku,
        decided: row._count._all,
        expectedText: text(num(row._sum.expectedQuantity)),
        approvedText: text(at.approved),
        notApprovedText: text(at.other),
        approvedShare: whole.greaterThan(0)
          ? at.approved.times(100).dividedBy(whole).toFixed(1)
          : null,
      };
    })
    .sort(
      (a, b) => b.decided - a.decided || a.name.localeCompare(b.name, "es"),
    );
  const defectOf = new Map(defects.map((d) => [d.id, d]));
  const defectList: QualityKpiDefectRow[] = defectRows
    .filter((row) => defectOf.has(row.defectId))
    .map((row) => {
      const defect = defectOf.get(row.defectId)!;
      return {
        defectId: row.defectId,
        name: defect.name,
        archived: defect.archivedAt !== null,
        inspections: row._count._all,
      };
    })
    .sort(
      (a, b) =>
        b.inspections - a.inspections || a.name.localeCompare(b.name, "es"),
    );

  return {
    period,
    facility,
    facilities,
    headline: current,
    ...(before ? { previous: { ...before, period: previous } } : {}),
    products: productRows.slice(0, QUALITY_KPI_TOP),
    defects: defectList.slice(0, QUALITY_KPI_TOP),
    open: {
      count: open._count._all,
      oldestAt: open._min.createdAt ?? null,
    },
    truncated,
  };
}
