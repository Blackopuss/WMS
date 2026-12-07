import "server-only";

import { dec, type Decimal } from "@/lib";
import {
  companyTimeZone,
  dayOf,
  formatStock,
  formatValue,
  previousPeriod,
  resolvePeriod,
  shareOf,
  shippedOnTime,
  timeFigures,
  windowOf,
  type KpiPeriod,
} from "@/modules/inventory";
import { can, loadScope, loadSubject } from "@/platform/authorization";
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

import type { ProductionActor } from "./recipes";

export const PRODUCTION_KPI_ORDERS_MAX = 2_000;
export const PRODUCTION_KPI_GROUPS_MAX = 5_000;
export const PRODUCTION_KPI_LINES_MAX = 10_000;
export const PRODUCTION_KPI_TOP = 20;

type Client = ReturnType<typeof forOrganization>;
type Range = { gte: Date; lt: Date };

export type ProductionKpiTimes = {
  count: number;
  medianMs: number | null;
  p90Ms: number | null;
};

export type ProductionKpiHeadline = {
  closed: number;
  complete: number;
  withDueDay: number;
  onTime: number;
  completeOnTime: number;
  completeShare: string | null;
  onTimeShare: string | null;
  completeOnTimeShare: string | null;
  cancelled: number;
  reports: number;
  scraps: number;
  releaseToClose: ProductionKpiTimes;
  releaseToStart: ProductionKpiTimes;
  truncated: boolean;
};

export type ProductionKpiProductRow = {
  productId: string;
  name: string;
  sku: string;
  reports: number;
  goodText: string;
  badText: string;
  yieldShare: string | null;
  value?: string;
  unitCost?: string | null;
  costUnknown?: boolean;
};

export type ProductionKpiScrapRow = {
  productId: string;
  name: string;
  sku: string;
  records: number;
  scrapText: string;
  consumedText: string;
  scrapShare: string | null;
  value?: string;
};

export type ProductionKpiMaterialRow = {
  productId: string;
  name: string;
  sku: string;
  recipeText: string;
  usedText: string;
  yieldShare: string | null;
};

export type ProductionKpiAreaRow = {
  areaId: string;
  name: string;
  closed: number;
  reports: number;
  scraps: number;
  medianReleaseToCloseMs: number | null;
};

export type ProductionIndicators = {
  period: KpiPeriod;
  facility: { id: string; name: string };
  facilities: { id: string; name: string }[];
  headline: ProductionKpiHeadline;
  previous?: ProductionKpiHeadline & { period: KpiPeriod };
  products: ProductionKpiProductRow[];
  scrap: ProductionKpiScrapRow[];
  materials: ProductionKpiMaterialRow[];
  areas: ProductionKpiAreaRow[];
  producedValue?: string;
  scrapValue?: string;
  truncated: boolean;
};

type OrderPlace = {
  facilityId: string;
  area?: LocationScopeWhere;
};

const num = (value: { toString(): string } | null | undefined) =>
  dec(value ? value.toString() : "0");

const id36 = (value: unknown) =>
  typeof value === "string" && value ? value.slice(0, 36) : null;

const ymd = (day: Date | null) => (day ? day.toISOString().slice(0, 10) : null);

const times = (values: number[]): ProductionKpiTimes => timeFigures(values);

type ClosedOrder = {
  id: string;
  productId: string;
  areaLocationId: string;
  quantity: { toString(): string };
  dueOn: Date | null;
  releasedAt: Date | null;
  startedAt: Date | null;
  closedAt: Date | null;
  recipeVersion: { baseQuantity: { toString(): string } } | null;
};

async function headlineOf(
  client: Client,
  place: OrderPlace,
  range: Range,
  timeZone: string,
): Promise<{
  headline: ProductionKpiHeadline;
  closed: ClosedOrder[];
  good: Map<string, Decimal>;
}> {
  const [rows, cancelled, reports, scraps] = await Promise.all([
    client.productionOrder.findMany({
      where: { ...place, status: "CLOSED", closedAt: range },
      orderBy: [{ closedAt: "desc" }, { id: "desc" }],
      take: PRODUCTION_KPI_ORDERS_MAX + 1,
      select: {
        id: true,
        productId: true,
        areaLocationId: true,
        quantity: true,
        dueOn: true,
        releasedAt: true,
        startedAt: true,
        closedAt: true,
        recipeVersion: { select: { baseQuantity: true } },
      },
    }),
    client.productionOrder.count({
      where: { ...place, status: "CANCELLED", cancelledAt: range },
    }),
    client.productionReport.count({
      where: { createdAt: range, reversedAt: null, order: place },
    }),
    client.productionScrap.count({
      where: { createdAt: range, order: place },
    }),
  ]);
  const truncated = rows.length > PRODUCTION_KPI_ORDERS_MAX;
  const closed = rows.slice(0, PRODUCTION_KPI_ORDERS_MAX);
  const good = new Map<string, Decimal>();
  if (closed.length > 0) {
    const sums = await client.productionReport.groupBy({
      by: ["orderId"],
      where: { orderId: { in: closed.map((o) => o.id) }, reversedAt: null },
      _sum: { goodQuantity: true },
    });
    for (const row of sums) {
      good.set(row.orderId, num(row._sum.goodQuantity));
    }
  }
  let complete = 0;
  let withDueDay = 0;
  let onTime = 0;
  let completeOnTime = 0;
  const toClose: number[] = [];
  const toStart: number[] = [];
  for (const order of closed) {
    const isComplete = (good.get(order.id) ?? dec(0)).greaterThanOrEqualTo(
      num(order.quantity),
    );
    if (isComplete) complete += 1;
    const due = ymd(order.dueOn);
    if (due) {
      withDueDay += 1;
      if (shippedOnTime(order.closedAt, due, timeZone)) {
        onTime += 1;
        if (isComplete) completeOnTime += 1;
      }
    }
    if (order.releasedAt && order.closedAt) {
      toClose.push(order.closedAt.getTime() - order.releasedAt.getTime());
    }
    if (order.releasedAt && order.startedAt) {
      toStart.push(order.startedAt.getTime() - order.releasedAt.getTime());
    }
  }
  return {
    headline: {
      closed: closed.length,
      complete,
      withDueDay,
      onTime,
      completeOnTime,
      completeShare: shareOf(complete, closed.length),
      onTimeShare: shareOf(onTime, withDueDay),
      completeOnTimeShare: shareOf(completeOnTime, withDueDay),
      cancelled,
      reports,
      scraps,
      releaseToClose: times(toClose),
      releaseToStart: times(toStart),
      truncated,
    },
    closed,
    good,
  };
}

function rangeOf(period: KpiPeriod, timeZone: string): Range {
  const start = windowOf(period.from, timeZone);
  const end = windowOf(period.next, timeZone);
  if (!start || !end) throw new Error("Unreadable period");
  return { gte: start.range.gte, lt: end.range.gte };
}

const byCountThenName =
  <T extends { name: string }>(count: (row: T) => number) =>
  (a: T, b: T) =>
    count(b) - count(a) || a.name.localeCompare(b.name, "es");

export async function getProductionIndicators(
  actor: ProductionActor,
  options: {
    preset?: unknown;
    from?: unknown;
    to?: unknown;
    facilityId?: unknown;
    compare?: boolean;
    now?: Date;
  } = {},
): Promise<ProductionIndicators> {
  await assertModulePermission(
    actor.organizationId,
    actor.userId,
    "analytics.production.read",
  );
  await assertModuleReadable(actor.organizationId, "production");
  const client = forOrganization(actor.organizationId);
  const [timeZone, active, scope, scoped, subject, allFacilities] =
    await Promise.all([
      companyTimeZone(client),
      activeFacilityOf(client, actor.userId),
      loadScope(client, actor.userId),
      locationScopeWhere(client, actor.userId),
      loadSubject(actor.organizationId, actor.userId),
      client.facility.findMany({
        where: { archivedAt: null },
        orderBy: [{ name: "asc" }, { id: "asc" }],
        select: { id: true, name: true },
      }),
    ]);
  const costs = can(subject, "inventory.cost.read");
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
  const place: OrderPlace = {
    facilityId: facility.id,
    ...(isLimited(scoped) ? { area: scoped } : {}),
  };
  const reportWhere = { createdAt: range, reversedAt: null, order: place };
  const scrapWhere = { createdAt: range, order: place };

  const previous = previousPeriod(period);
  const [current, before, reportGroups, scrapGroups, consumedGroups] =
    await Promise.all([
      headlineOf(client, place, range, timeZone),
      options.compare === false
        ? null
        : headlineOf(client, place, rangeOf(previous, timeZone), timeZone),
      client.productionReport.groupBy({
        by: ["orderId"],
        where: reportWhere,
        _sum: { goodQuantity: true, badQuantity: true },
        _count: { _all: true },
        orderBy: { orderId: "asc" },
        take: PRODUCTION_KPI_GROUPS_MAX + 1,
      }),
      client.productionScrap.groupBy({
        by: ["orderId", "productId"],
        where: scrapWhere,
        _sum: { quantity: true },
        _count: { _all: true },
        orderBy: [{ orderId: "asc" }, { productId: "asc" }],
        take: PRODUCTION_KPI_GROUPS_MAX + 1,
      }),
      client.productionReportLine.groupBy({
        by: ["productId"],
        where: { kind: "INPUT", report: reportWhere },
        _sum: { quantity: true },
        orderBy: { productId: "asc" },
        take: PRODUCTION_KPI_GROUPS_MAX + 1,
      }),
    ]);
  let truncated =
    current.headline.truncated ||
    (before?.headline.truncated ?? false) ||
    reportGroups.length > PRODUCTION_KPI_GROUPS_MAX ||
    scrapGroups.length > PRODUCTION_KPI_GROUPS_MAX ||
    consumedGroups.length > PRODUCTION_KPI_GROUPS_MAX;
  const reported = reportGroups.slice(0, PRODUCTION_KPI_GROUPS_MAX);
  const scrapped = scrapGroups.slice(0, PRODUCTION_KPI_GROUPS_MAX);
  const consumedRows = consumedGroups.slice(0, PRODUCTION_KPI_GROUPS_MAX);

  const orderInfo = new Map<string, { productId: string; area: string }>();
  for (const order of current.closed) {
    orderInfo.set(order.id, {
      productId: order.productId,
      area: order.areaLocationId,
    });
  }
  const unknownOrders = [
    ...new Set([
      ...reported.map((row) => row.orderId),
      ...scrapped.map((row) => row.orderId),
    ]),
  ].filter((id) => !orderInfo.has(id));
  const closedIds = current.closed.map((order) => order.id);

  const [otherOrders, closedLines, outputs, scrapMoves] = await Promise.all([
    unknownOrders.length > 0
      ? client.productionOrder.findMany({
          where: { id: { in: unknownOrders } },
          select: { id: true, productId: true, areaLocationId: true },
        })
      : [],
    closedIds.length > 0
      ? client.productionOrderLine.findMany({
          where: { orderId: { in: closedIds } },
          select: {
            id: true,
            orderId: true,
            productId: true,
            recipeQuantity: true,
          },
        })
      : [],
    costs
      ? client.productionReportLine.findMany({
          where: { kind: "OUTPUT", report: reportWhere },
          orderBy: { id: "asc" },
          take: PRODUCTION_KPI_LINES_MAX + 1,
          select: {
            productId: true,
            quantity: true,
            report: { select: { order: { select: { productId: true } } } },
            movementLine: { select: { unitCost: true } },
          },
        })
      : null,
    costs
      ? client.productionScrap.findMany({
          where: scrapWhere,
          orderBy: { id: "asc" },
          take: PRODUCTION_KPI_LINES_MAX + 1,
          select: {
            productId: true,
            movement: {
              select: {
                lines: {
                  where: { direction: "OUT" },
                  select: { baseQuantity: true, unitCost: true },
                },
              },
            },
          },
        })
      : null,
  ]);
  for (const order of otherOrders) {
    orderInfo.set(order.id, {
      productId: order.productId,
      area: order.areaLocationId,
    });
  }
  const lineIds = closedLines.map((line) => line.id);
  const [consumedByLine, scrapByLine] = await Promise.all([
    lineIds.length > 0
      ? client.productionReportLine.groupBy({
          by: ["orderLineId"],
          where: {
            kind: "INPUT",
            orderLineId: { in: lineIds },
            report: { reversedAt: null },
          },
          _sum: { quantity: true },
        })
      : [],
    lineIds.length > 0
      ? client.productionScrap.groupBy({
          by: ["orderLineId"],
          where: { orderLineId: { in: lineIds } },
          _sum: { quantity: true },
        })
      : [],
  ]);

  const productIds = new Set<string>();
  for (const info of orderInfo.values()) productIds.add(info.productId);
  for (const row of scrapped) productIds.add(row.productId);
  for (const line of closedLines) productIds.add(line.productId);
  const areaIds = new Set<string>();
  for (const info of orderInfo.values()) areaIds.add(info.area);
  const [products, areas] = await Promise.all([
    productIds.size > 0
      ? client.product.findMany({
          where: { id: { in: [...productIds] } },
          select: { id: true, name: true, sku: true, unitCode: true },
        })
      : [],
    areaIds.size > 0
      ? client.location.findMany({
          where: { id: { in: [...areaIds] } },
          select: { id: true, name: true },
        })
      : [],
  ]);
  const productOf = new Map(products.map((p) => [p.id, p]));
  const nameOf = (id: string) => productOf.get(id)?.name ?? "";
  const skuOf = (id: string) => productOf.get(id)?.sku ?? "";
  const unitOf = (id: string) => productOf.get(id)?.unitCode ?? "pieza";
  const stock = (value: Decimal, productId: string) =>
    formatStock(value.toDecimalPlaces(3).toString(), unitOf(productId));

  const made = new Map<
    string,
    { reports: number; good: Decimal; bad: Decimal }
  >();
  for (const row of reported) {
    const info = orderInfo.get(row.orderId);
    if (!info) continue;
    const at = made.get(info.productId) ?? {
      reports: 0,
      good: dec(0),
      bad: dec(0),
    };
    at.reports += row._count._all;
    at.good = at.good.plus(num(row._sum.goodQuantity));
    at.bad = at.bad.plus(num(row._sum.badQuantity));
    made.set(info.productId, at);
  }
  const outputValue = new Map<string, { value: Decimal; unknown: boolean }>();
  let producedTotal = dec(0);
  if (outputs) {
    if (outputs.length > PRODUCTION_KPI_LINES_MAX) truncated = true;
    for (const line of outputs.slice(0, PRODUCTION_KPI_LINES_MAX)) {
      const cost = line.movementLine.unitCost;
      const value = cost ? num(cost).times(num(line.quantity)) : dec(0);
      producedTotal = producedTotal.plus(value);
      if (line.productId !== line.report.order.productId) continue;
      const at = outputValue.get(line.productId) ?? {
        value: dec(0),
        unknown: false,
      };
      at.value = at.value.plus(value);
      if (!cost) at.unknown = true;
      outputValue.set(line.productId, at);
    }
  }
  const productRows: ProductionKpiProductRow[] = [...made.entries()].map(
    ([productId, at]) => {
      const row: ProductionKpiProductRow = {
        productId,
        name: nameOf(productId),
        sku: skuOf(productId),
        reports: at.reports,
        goodText: stock(at.good, productId),
        badText: stock(at.bad, productId),
        yieldShare: at.good.plus(at.bad).greaterThan(0)
          ? at.good.times(100).dividedBy(at.good.plus(at.bad)).toFixed(1)
          : null,
      };
      if (outputs) {
        const value = outputValue.get(productId);
        row.value = formatValue(value?.value ?? "0");
        row.unitCost =
          value && at.good.greaterThan(0)
            ? formatValue(value.value.dividedBy(at.good).toFixed(6))
            : null;
        row.costUnknown = value?.unknown ?? false;
      }
      return row;
    },
  );
  productRows.sort(byCountThenName((row) => row.reports));

  const consumedOf = new Map(
    consumedRows.map((row) => [row.productId, num(row._sum.quantity)]),
  );
  const scrapOf = new Map<string, { records: number; quantity: Decimal }>();
  for (const row of scrapped) {
    const at = scrapOf.get(row.productId) ?? { records: 0, quantity: dec(0) };
    at.records += row._count._all;
    at.quantity = at.quantity.plus(num(row._sum.quantity));
    scrapOf.set(row.productId, at);
  }
  const scrapValueOf = new Map<string, Decimal>();
  let scrapTotal = dec(0);
  if (scrapMoves) {
    if (scrapMoves.length > PRODUCTION_KPI_LINES_MAX) truncated = true;
    for (const scrap of scrapMoves.slice(0, PRODUCTION_KPI_LINES_MAX)) {
      let value = dec(0);
      for (const line of scrap.movement.lines) {
        if (line.unitCost)
          value = value.plus(num(line.unitCost).times(num(line.baseQuantity)));
      }
      scrapTotal = scrapTotal.plus(value);
      scrapValueOf.set(
        scrap.productId,
        (scrapValueOf.get(scrap.productId) ?? dec(0)).plus(value),
      );
    }
  }
  const scrapRows: ProductionKpiScrapRow[] = [...scrapOf.entries()].map(
    ([productId, at]) => {
      const consumed = consumedOf.get(productId) ?? dec(0);
      const whole = consumed.plus(at.quantity);
      const row: ProductionKpiScrapRow = {
        productId,
        name: nameOf(productId),
        sku: skuOf(productId),
        records: at.records,
        scrapText: stock(at.quantity, productId),
        consumedText: stock(consumed, productId),
        scrapShare: whole.greaterThan(0)
          ? at.quantity.times(100).dividedBy(whole).toFixed(1)
          : null,
      };
      if (scrapMoves) {
        row.value = formatValue(scrapValueOf.get(productId) ?? "0");
      }
      return row;
    },
  );
  scrapRows.sort(byCountThenName((row) => row.records));

  const consumedLine = new Map(
    consumedByLine.map((row) => [row.orderLineId, num(row._sum.quantity)]),
  );
  const scrapLine = new Map(
    scrapByLine.map((row) => [row.orderLineId, num(row._sum.quantity)]),
  );
  const closedOf = new Map(current.closed.map((order) => [order.id, order]));
  const usage = new Map<string, { recipe: Decimal; used: Decimal }>();
  for (const line of closedLines) {
    const order = closedOf.get(line.orderId);
    const base = order?.recipeVersion
      ? num(order.recipeVersion.baseQuantity)
      : dec(0);
    if (!order || !base.greaterThan(0)) continue;
    const good = current.good.get(order.id) ?? dec(0);
    const at = usage.get(line.productId) ?? { recipe: dec(0), used: dec(0) };
    at.recipe = at.recipe.plus(
      num(line.recipeQuantity).times(good).dividedBy(base),
    );
    at.used = at.used
      .plus(consumedLine.get(line.id) ?? dec(0))
      .plus(scrapLine.get(line.id) ?? dec(0));
    usage.set(line.productId, at);
  }
  const materialRows: ProductionKpiMaterialRow[] = [...usage.entries()]
    .filter(([, at]) => at.used.greaterThan(0) || at.recipe.greaterThan(0))
    .map(([productId, at]) => ({
      productId,
      name: nameOf(productId),
      sku: skuOf(productId),
      recipeText: stock(at.recipe, productId),
      usedText: stock(at.used, productId),
      yieldShare: at.used.greaterThan(0)
        ? at.recipe.times(100).dividedBy(at.used).toFixed(1)
        : null,
    }));
  const usedOf = (id: string) => usage.get(id)?.used ?? dec(0);
  materialRows.sort(
    (a, b) =>
      usedOf(b.productId).comparedTo(usedOf(a.productId)) ||
      a.name.localeCompare(b.name, "es"),
  );

  const areaName = new Map(areas.map((area) => [area.id, area.name]));
  const areaRows = new Map<
    string,
    { closed: number; reports: number; scraps: number; toClose: number[] }
  >();
  const areaAt = (id: string) => {
    const at = areaRows.get(id) ?? {
      closed: 0,
      reports: 0,
      scraps: 0,
      toClose: [],
    };
    areaRows.set(id, at);
    return at;
  };
  for (const order of current.closed) {
    const at = areaAt(order.areaLocationId);
    at.closed += 1;
    if (order.releasedAt && order.closedAt) {
      at.toClose.push(order.closedAt.getTime() - order.releasedAt.getTime());
    }
  }
  for (const row of reported) {
    const info = orderInfo.get(row.orderId);
    if (info) areaAt(info.area).reports += row._count._all;
  }
  for (const row of scrapped) {
    const info = orderInfo.get(row.orderId);
    if (info) areaAt(info.area).scraps += row._count._all;
  }
  const areaList: ProductionKpiAreaRow[] = [...areaRows.entries()]
    .filter(([id]) => areaName.has(id))
    .map(([id, at]) => ({
      areaId: id,
      name: areaName.get(id)!,
      closed: at.closed,
      reports: at.reports,
      scraps: at.scraps,
      medianReleaseToCloseMs: timeFigures(at.toClose).medianMs,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "es"));

  return {
    period,
    facility,
    facilities,
    headline: current.headline,
    ...(before ? { previous: { ...before.headline, period: previous } } : {}),
    products: productRows.slice(0, PRODUCTION_KPI_TOP),
    scrap: scrapRows.slice(0, PRODUCTION_KPI_TOP),
    materials: materialRows.slice(0, PRODUCTION_KPI_TOP),
    areas: areaList,
    ...(costs
      ? {
          producedValue: formatValue(producedTotal),
          scrapValue: formatValue(scrapTotal),
        }
      : {}),
    truncated,
  };
}
