import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

import { newId } from "@/lib";
import {
  createProductionOrder,
  releaseProductionOrder,
  reportProduction,
  type ProductionActor,
} from "@/modules/production";
import { createDefect } from "@/modules/quality";
import { invalidateEntitlements } from "@/platform/entitlements";
import { db } from "@/server";

import {
  company,
  enter,
  member,
  place,
  product,
  recipe,
  setting,
} from "../setup/production";
import {
  decideInspection,
  getQualityIndicators,
  startInspection,
} from "../setup/quality";

afterEach(() => invalidateEntitlements());
afterAll(() => db.$disconnect());

const DAY = 86_400_000;
const key = () => newId();
const MODULES = [
  "inventory",
  "warehouse",
  "analytics",
  "production",
  "quality",
];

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

async function released(
  actor: ProductionActor,
  productId: string,
  area: string,
  quantity: string,
) {
  const made = await createProductionOrder(actor, {
    productId,
    quantity,
    areaLocationId: area,
  });
  if (!made.ok) throw new Error(JSON.stringify(made));
  const done = await releaseProductionOrder(actor, made.orderId);
  if (!done.ok) throw new Error(JSON.stringify(done));
  return made.orderId;
}

async function made(actor: ProductionActor, orderId: string, good: string) {
  const done = await reportProduction(actor, orderId, {
    good,
    idempotencyKey: key(),
  });
  if (!done.ok) throw new Error(JSON.stringify(done));
  const line = await db.productionReportLine.findFirstOrThrow({
    where: { reportId: done.reportId, kind: "OUTPUT" },
  });
  return line.id;
}

async function start(
  actor: ProductionActor,
  productId: string,
  area: string,
  lineId: string,
) {
  const started = await startInspection(actor, {
    productId,
    locationId: area,
    origin: "PRODUCTION",
    lineId,
    idempotencyKey: key(),
  });
  if (!started.ok) throw new Error(JSON.stringify(started));
  return started.inspectionId;
}

async function decide(
  actor: ProductionActor,
  inspectionId: string,
  outcomes: { status: string; quantity: string; reason?: string }[],
  defects: { defectId: string; quantity: string }[] = [],
) {
  const done = await decideInspection(actor, {
    inspectionId,
    idempotencyKey: key(),
    outcomes,
    defects,
  });
  if (!done.ok) throw new Error(JSON.stringify(done));
}

async function scenario() {
  const { owner, facilityId } = await company(MODULES);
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
  await recipe(owner, crate, [[board, "2"]]);
  await enter(owner, board, shelf, "200");
  const defect = await createDefect(owner, { name: `Rayado ${key()}` });
  if (!defect.ok || !defect.defectId) throw new Error(JSON.stringify(defect));

  const orderId = await released(owner, crate, area, "10");
  const first = await made(owner, orderId, "4");
  const second = await made(owner, orderId, "3");
  const third = await made(owner, orderId, "3");
  const clean = await start(owner, crate, area, first);
  await decide(owner, clean, [{ status: "AVAILABLE", quantity: "4" }]);
  const rejected = await start(owner, crate, area, second);
  await decide(
    owner,
    rejected,
    [
      { status: "AVAILABLE", quantity: "2" },
      { status: "REJECTED", quantity: "1", reason: "Rayada" },
    ],
    [{ defectId: defect.defectId, quantity: "1" }],
  );
  await start(owner, crate, area, third);
  return {
    owner,
    facilityId,
    zone,
    area,
    otherArea,
    crate,
    defectId: defect.defectId,
  };
}

describe("getQualityIndicators (WMS-33, ADR 0106)", () => {
  it("counts what passed at the first, by origin, product and defect", async () => {
    const { owner, crate, defectId } = await scenario();
    const kpi = await getQualityIndicators(owner, { preset: "7" });
    expect(kpi.headline).toMatchObject({
      decided: 2,
      firstPass: 1,
      firstPassShare: "50.0",
      withDefects: 1,
      byOrigin: [
        {
          origin: "PRODUCTION",
          decided: 2,
          firstPass: 1,
          firstPassShare: "50.0",
        },
      ],
      truncated: false,
    });
    expect(kpi.headline.startToDecision.count).toBe(2);
    expect(kpi.headline.reportToDecision.count).toBe(2);
    expect(kpi.products).toEqual([
      expect.objectContaining({
        productId: crate,
        decided: 2,
        expectedText: "7 piezas",
        approvedText: "6 piezas",
        notApprovedText: "1 pieza",
        approvedShare: "85.7",
      }),
    ]);
    expect(kpi.defects).toEqual([
      expect.objectContaining({ defectId, inspections: 1, archived: false }),
    ]);
    expect(kpi.open.count).toBe(1);
    expect(kpi.open.oldestAt).toBeInstanceOf(Date);
  }, 120_000);

  it("compares with the period before", async () => {
    const { owner } = await scenario();
    const later = await getQualityIndicators(owner, {
      preset: "7",
      now: new Date(Date.now() + 10 * DAY),
    });
    expect(later.headline).toMatchObject({ decided: 0, firstPassShare: null });
    expect(later.previous).toMatchObject({
      decided: 2,
      firstPass: 1,
      withDefects: 1,
    });
    expect(later.open.count).toBe(1);
  }, 120_000);

  it("only counts the places in the person's scope", async () => {
    const at = await scenario();
    const { owner, crate, otherArea, zone, facilityId } = at;
    const other = await released(owner, crate, otherArea, "2");
    const line = await made(owner, other, "2");
    const elsewhere = await start(owner, crate, otherArea, line);
    await decide(owner, elsewhere, [{ status: "AVAILABLE", quantity: "2" }]);

    const whole = await getQualityIndicators(owner, { preset: "7" });
    expect(whole.headline.decided).toBe(3);

    const limited = await member(
      owner.organizationId,
      ["quality_inspector"],
      [{ facilityId, locationId: zone }],
    );
    const kpi = await getQualityIndicators(limited, { preset: "7" });
    expect(kpi.headline).toMatchObject({ decided: 2, firstPass: 1 });
    expect(kpi.products[0]).toMatchObject({ expectedText: "7 piezas" });
  }, 120_000);

  it("who reads them, and nothing without Calidad", async () => {
    const { owner } = await scenario();
    const id = owner.organizationId;
    for (const role of [
      "administrator",
      "manager",
      "viewer",
      "quality_inspector",
    ] as const) {
      const person = await member(id, [role]);
      const kpi = await getQualityIndicators(person, { preset: "7" });
      expect(kpi.headline.decided, role).toBe(2);
    }
    for (const role of [
      "production_supervisor",
      "production_operator",
      "warehouse",
      "supervisor",
    ] as const) {
      const person = await member(id, [role]);
      await expect(
        getQualityIndicators(person, { preset: "7" }),
        role,
      ).rejects.toThrow();
    }
    const plain = await company([
      "inventory",
      "warehouse",
      "analytics",
      "production",
    ]);
    await expect(
      getQualityIndicators(plain.owner, { preset: "7" }),
    ).rejects.toThrow();
  }, 120_000);

  it("reads the database a fixed number of times", async () => {
    const { owner, crate, otherArea } = await scenario();
    const queries = await countingQueries();
    let plain = 0;
    try {
      queries.reset();
      await getQualityIndicators(owner, { preset: "30" });
      plain = queries.count();
      expect(plain).toBeLessThanOrEqual(40);
    } finally {
      queries.restore();
    }
    const other = await released(owner, crate, otherArea, "2");
    const line = await made(owner, other, "2");
    const more = await start(owner, crate, otherArea, line);
    await decide(owner, more, [{ status: "AVAILABLE", quantity: "2" }]);
    const again = await countingQueries();
    try {
      again.reset();
      await getQualityIndicators(owner, { preset: "30" });
      expect(again.count()).toBe(plain);
    } finally {
      again.restore();
    }
  }, 120_000);
});
