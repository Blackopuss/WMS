import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

import { newId } from "@/lib";
import { dayOf, registerEntry } from "@/modules/inventory";
import {
  cancelProductionOrder,
  closeProductionOrder,
  createProductionOrder,
  getProductionIndicators,
  releaseProductionOrder,
  reportMaterialScrap,
  reportProduction,
  type ProductionActor,
} from "@/modules/production";
import { invalidateEntitlements } from "@/platform/entitlements";
import { db } from "@/server";

import {
  company,
  linesOf,
  member,
  place,
  product,
  recipe,
  setting,
} from "../setup/production";

afterEach(() => invalidateEntitlements());
afterAll(() => db.$disconnect());

const DAY = 86_400_000;
const key = () => newId();

async function countingQueries() {
  const adapter = await new PrismaMariaDb({
    host: process.env.DATABASE_HOST!,
    port: Number(process.env.DATABASE_PORT ?? 3306),
    user: process.env.DATABASE_APP_USER!,
    password: process.env.DATABASE_APP_PASSWORD!,
    database: process.env.DATABASE_NAME!,
    connectionLimit: 1,
    allowPublicKeyRetrieval: true,
  }).connect();
  const queryable = Object.getPrototypeOf(Object.getPrototypeOf(adapter));
  await adapter.dispose();
  const reads = vi.spyOn(queryable, "queryRaw");
  const writes = vi.spyOn(queryable, "executeRaw");
  return {
    count: () => reads.mock.calls.length + writes.mock.calls.length,
    reset: () => {
      reads.mockClear();
      writes.mockClear();
    },
    restore: () => {
      reads.mockRestore();
      writes.mockRestore();
    },
  };
}

async function stock(
  actor: ProductionActor,
  productId: string,
  locationId: string,
  quantity: string,
  unitCost: string,
) {
  const done = await registerEntry(actor, {
    productId,
    locationId,
    quantity,
    unitCost,
    acceptRepeat: true,
  });
  if (!done.ok) throw new Error(JSON.stringify(done));
}

async function today(organizationId: string) {
  const org = await db.organization.findUniqueOrThrow({
    where: { id: organizationId },
    select: { timeZone: true },
  });
  return (shift: number) =>
    dayOf(new Date(Date.now() + shift * DAY), org.timeZone);
}

async function openOrder(
  actor: ProductionActor,
  productId: string,
  area: string,
  quantity: string,
  dueOn?: string,
) {
  const made = await createProductionOrder(actor, {
    productId,
    quantity,
    areaLocationId: area,
    ...(dueOn ? { dueOn } : {}),
  });
  if (!made.ok) throw new Error(JSON.stringify(made));
  const released = await releaseProductionOrder(actor, made.orderId);
  if (!released.ok) throw new Error(JSON.stringify(released));
  return made.orderId;
}

async function report(
  actor: ProductionActor,
  orderId: string,
  good: string,
  bad?: string,
) {
  const done = await reportProduction(actor, orderId, {
    good,
    ...(bad ? { bad, badReason: "Golpeadas" } : {}),
    idempotencyKey: key(),
  });
  if (!done.ok) throw new Error(JSON.stringify(done));
}

async function shop() {
  const { owner, facilityId } = await company();
  await setting(owner, "production.report.photo", "optional");
  const zone = await place(owner, "Zona");
  const area = await place(owner, "Línea", {
    type: "PRODUCTION",
    parentId: zone,
    level: 2,
  });
  const otherZone = await place(owner, "Zona B");
  const otherArea = await place(owner, "Línea B", {
    type: "PRODUCTION",
    parentId: otherZone,
    level: 2,
  });
  const shelf = await place(owner, "Rack");
  const crate = await product(owner, "Crate");
  const board = await product(owner, "Tabla");
  const screw = await product(owner, "Pija");
  await recipe(owner, crate, [
    [board, "4"],
    [screw, "5"],
  ]);
  await stock(owner, board, shelf, "300", "2");
  await stock(owner, screw, shelf, "300", "1");
  const day = await today(owner.organizationId);
  return {
    owner,
    facilityId,
    zone,
    area,
    otherArea,
    shelf,
    crate,
    board,
    screw,
    day,
  };
}

async function scenario() {
  const at = await shop();
  const { owner, crate, area, board, day } = at;
  const complete = await openOrder(owner, crate, area, "10", day(5));
  await report(owner, complete, "10");
  const closedComplete = await closeProductionOrder(owner, complete, "");
  if (!closedComplete.ok) throw new Error(JSON.stringify(closedComplete));

  const late = await openOrder(owner, crate, area, "10", day(-1));
  await report(owner, late, "6", "2");
  const [boardLine] = (await linesOf(late)).filter(
    (line) => line.productId === board,
  );
  const scrapped = await reportMaterialScrap(owner, late, {
    orderLineId: boardLine!.id,
    quantity: "3",
    reason: "Se rompieron",
    idempotencyKey: key(),
  });
  if (!scrapped.ok) throw new Error(JSON.stringify(scrapped));
  const closedLate = await closeProductionOrder(owner, late, "Faltó tabla");
  if (!closedLate.ok) throw new Error(JSON.stringify(closedLate));

  const cancelled = await openOrder(owner, crate, area, "5");
  const undone = await cancelProductionOrder(owner, cancelled, "Ya no");
  if (!undone.ok) throw new Error(JSON.stringify(undone));
  return at;
}

describe("getProductionIndicators (WMS-33, ADR 0106)", () => {
  it("counts closed orders, what was made, scrap and material against the recipe", async () => {
    const { owner, crate, board, screw, area } = await scenario();
    const kpi = await getProductionIndicators(owner, { preset: "7" });

    expect(kpi.headline).toMatchObject({
      closed: 2,
      complete: 1,
      completeShare: "50.0",
      withDueDay: 2,
      onTime: 1,
      onTimeShare: "50.0",
      completeOnTime: 1,
      completeOnTimeShare: "50.0",
      cancelled: 1,
      reports: 2,
      scraps: 1,
      truncated: false,
    });
    expect(kpi.headline.releaseToClose.count).toBe(2);
    expect(kpi.headline.releaseToStart.count).toBe(2);
    expect(kpi.products).toEqual([
      expect.objectContaining({
        productId: crate,
        reports: 2,
        goodText: "16 piezas",
        badText: "2 piezas",
        yieldShare: "88.9",
        value: "$234.00",
        costUnknown: false,
      }),
    ]);
    expect(kpi.products[0]!.unitCost).toMatch(/^\$14\.6[23]$/);
    expect(kpi.scrap).toEqual([
      expect.objectContaining({
        productId: board,
        records: 1,
        scrapText: "3 piezas",
        consumedText: "72 piezas",
        scrapShare: "4.0",
        value: "$6.00",
      }),
    ]);
    expect(kpi.materials).toEqual([
      expect.objectContaining({
        productId: screw,
        recipeText: "80 piezas",
        usedText: "90 piezas",
        yieldShare: "88.9",
      }),
      expect.objectContaining({
        productId: board,
        recipeText: "64 piezas",
        usedText: "75 piezas",
        yieldShare: "85.3",
      }),
    ]);
    expect(kpi.areas).toEqual([
      expect.objectContaining({
        areaId: area,
        closed: 2,
        reports: 2,
        scraps: 1,
      }),
    ]);
    expect(kpi.producedValue).toBe("$234.00");
    expect(kpi.scrapValue).toBe("$6.00");
  }, 120_000);

  it("measures material against the exact recipe, not the order line rounded to the step", async () => {
    const { owner, area, shelf } = await shop();
    const bowl = await product(owner, "Tazón");
    const clay = await product(owner, "Barro");
    await recipe(owner, bowl, [[clay, "1"]], "3");
    await stock(owner, clay, shelf, "50", "3");
    const id = await openOrder(owner, bowl, area, "10");
    await report(owner, id, "5", "5");
    const closed = await closeProductionOrder(owner, id, "Salieron malas");
    if (!closed.ok) throw new Error(JSON.stringify(closed));

    const kpi = await getProductionIndicators(owner, { preset: "7" });
    expect(kpi.materials).toEqual([
      expect.objectContaining({
        productId: clay,
        recipeText: "1.667 piezas",
        usedText: "4 piezas",
        yieldShare: "41.7",
      }),
    ]);
    expect(kpi.products).toEqual([
      expect.objectContaining({
        productId: bowl,
        yieldShare: "50.0",
        costUnknown: false,
      }),
    ]);
  }, 120_000);

  it("compares with the period before", async () => {
    const { owner } = await scenario();
    const later = await getProductionIndicators(owner, {
      preset: "7",
      now: new Date(Date.now() + 10 * DAY),
    });
    expect(later.headline).toMatchObject({ closed: 0, reports: 0 });
    expect(later.products).toEqual([]);
    expect(later.previous).toMatchObject({
      closed: 2,
      completeShare: "50.0",
      reports: 2,
      scraps: 1,
      cancelled: 1,
    });
    const alone = await getProductionIndicators(owner, {
      preset: "7",
      compare: false,
    });
    expect(alone.previous).toBeUndefined();
  }, 120_000);

  it("only counts and names the areas in the person's scope", async () => {
    const at = await scenario();
    const { owner, crate, otherArea, zone, facilityId } = at;
    const elsewhere = await openOrder(owner, crate, otherArea, "4");
    await report(owner, elsewhere, "4");
    const closed = await closeProductionOrder(owner, elsewhere, "");
    if (!closed.ok) throw new Error(JSON.stringify(closed));

    const whole = await getProductionIndicators(owner, { preset: "7" });
    expect(whole.headline.closed).toBe(3);
    expect(whole.areas.map((row) => row.areaId).sort()).toEqual(
      [at.area, otherArea].sort(),
    );

    const limited = await member(
      owner.organizationId,
      ["production_supervisor"],
      [{ facilityId, locationId: zone }],
    );
    const kpi = await getProductionIndicators(limited, { preset: "7" });
    expect(kpi.headline).toMatchObject({ closed: 2, reports: 2 });
    expect(kpi.areas.map((row) => row.areaId)).toEqual([at.area]);
    expect(JSON.stringify(kpi)).not.toContain(otherArea);
    expect(kpi.products[0]).toMatchObject({ goodText: "16 piezas" });
  }, 120_000);

  it("who reads them, costs only with costs, and nothing without the module", async () => {
    const { owner } = await scenario();
    const id = owner.organizationId;
    for (const role of [
      "administrator",
      "manager",
      "viewer",
      "production_supervisor",
    ] as const) {
      const person = await member(id, [role]);
      const kpi = await getProductionIndicators(person, { preset: "7" });
      expect(kpi.headline.closed, role).toBe(2);
    }
    for (const role of [
      "production_operator",
      "quality_inspector",
      "warehouse",
      "supervisor",
      "operator",
    ] as const) {
      const person = await member(id, [role]);
      await expect(
        getProductionIndicators(person, { preset: "7" }),
        role,
      ).rejects.toThrow();
    }
    const supervisor = await member(id, ["production_supervisor"]);
    const blind = await getProductionIndicators(supervisor, { preset: "7" });
    expect(blind.producedValue).toBeUndefined();
    expect(blind.scrapValue).toBeUndefined();
    expect(blind.products[0]).not.toHaveProperty("value");
    expect(blind.products[0]).not.toHaveProperty("unitCost");
    expect(blind.scrap[0]).not.toHaveProperty("value");

    const plain = await company(["inventory", "warehouse", "analytics"]);
    await expect(
      getProductionIndicators(plain.owner, { preset: "7" }),
    ).rejects.toThrow();
  }, 120_000);

  it("reads the database a fixed number of times", async () => {
    const { owner, crate, otherArea } = await scenario();
    const queries = await countingQueries();
    try {
      queries.reset();
      await getProductionIndicators(owner, { preset: "30" });
      const plain = queries.count();
      expect(plain).toBeLessThanOrEqual(50);
      queries.restore();
      for (const quantity of ["2", "3"]) {
        const more = await openOrder(owner, crate, otherArea, quantity);
        await report(owner, more, quantity, "1");
        const closed = await closeProductionOrder(owner, more, "");
        if (!closed.ok) throw new Error(JSON.stringify(closed));
      }
      const again = await countingQueries();
      try {
        again.reset();
        await getProductionIndicators(owner, { preset: "30" });
        expect(again.count()).toBe(plain);
      } finally {
        again.restore();
      }
    } finally {
      queries.restore();
    }
  }, 120_000);
});
