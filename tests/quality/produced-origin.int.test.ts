import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

import { newId } from "@/lib";
import {
  NO_PRODUCED_ORIGIN,
  changeStockStatus,
  type ProducedOrigin,
} from "@/modules/inventory";
import {
  releaseProductionOrder,
  reportProduction,
  type ProductionActor,
} from "@/modules/production";
import * as quality from "@/modules/quality";
import { producedOrigin } from "@/modules/registry";
import { invalidateEntitlements } from "@/platform/entitlements";
import { db, forOrganization } from "@/server";

import { relationsInto } from "../modularity/source-scan";
import { member, order, setting, workshop } from "../setup/production";

vi.hoisted(() => {
  process.env.WMS_QUERY_EVENTS = "1";
});

afterEach(() => invalidateEntitlements());
afterAll(() => db.$disconnect());

const QUALITY = [
  "inventory",
  "warehouse",
  "analytics",
  "production",
  "quality",
];
const key = () => newId();

async function produced(modules = QUALITY) {
  const shop = await workshop(modules);
  await setting(shop.owner, "production.report.photo", "optional");
  const orderId = await order(shop.owner, shop.crate, shop.area, "20");
  const released = await releaseProductionOrder(shop.owner, orderId);
  if (!released.ok) throw new Error(JSON.stringify(released));
  const done = await reportProduction(shop.owner, orderId, {
    good: "10",
    idempotencyKey: key(),
  });
  if (!done.ok) throw new Error(JSON.stringify(done));
  const line = await db.productionReportLine.findFirstOrThrow({
    where: { reportId: done.reportId, kind: "OUTPUT" },
  });
  return { ...shop, orderId, reportId: done.reportId, lineId: line.id };
}

async function startProduced(
  actor: ProductionActor,
  at: { crate: string; area: string; lineId: string },
  port: ProducedOrigin = producedOrigin,
) {
  const started = await quality.startInspection(
    actor,
    {
      productId: at.crate,
      locationId: at.area,
      origin: "PRODUCTION",
      lineId: at.lineId,
      idempotencyKey: key(),
    },
    port,
  );
  if (!started.ok) throw new Error(JSON.stringify(started));
  return started.inspectionId;
}

const productionTables = () => [...relationsInto("modules/production").tables];

function recordStatements() {
  let recording = false;
  const statements: string[] = [];
  (
    db as unknown as {
      $on(event: "query", listener: (event: { query: string }) => void): void;
    }
  ).$on("query", (event) => {
    if (recording) statements.push(event.query);
  });
  return {
    async during<T>(work: () => Promise<T>): Promise<T> {
      recording = true;
      try {
        return await work();
      } finally {
        recording = false;
      }
    },
    naming(tables: string[]) {
      return statements.filter((statement) =>
        tables.some((table) => new RegExp(`\`${table}\``).test(statement)),
      );
    },
    count: () => statements.length,
  };
}

function spyOn(port: ProducedOrigin) {
  const calls: string[] = [];
  const spied = Object.fromEntries(
    Object.entries(port).map(([name, method]) => [
      name,
      (...args: unknown[]) => {
        calls.push(name);
        return (method as (...args: unknown[]) => unknown)(...args);
      },
    ]),
  ) as ProducedOrigin;
  return { spied, calls };
}

async function snapshot(organizationId: string) {
  return {
    reports: await db.productionReport.count({ where: { organizationId } }),
    reportLines: await db.productionReportLine.count({
      where: { organizationId },
    }),
    orders: await db.productionOrder.count({ where: { organizationId } }),
    movements: await db.stockMovement.count({ where: { organizationId } }),
    balances: await db.stockBalance.findMany({
      where: { organizationId },
      select: { id: true, quantity: true },
      orderBy: { id: "asc" },
    }),
    audit: await db.auditEvent.count({ where: { organizationId } }),
    notices: await db.notification.count({ where: { organizationId } }),
  };
}

describe("Calidad with the empty port runs no statement on a table of Producción", () => {
  it("starts, lists, reads, decides and measures without touching Producción", async () => {
    const at = await produced();
    const inspector = await member(at.owner.organizationId, [
      "quality_inspector",
    ]);
    const producedVerification = await startProduced(inspector, at);
    const log = recordStatements();
    const tables = productionTables();
    expect(tables).toContain("production_report_line");

    await log.during(async () => {
      const start = await quality.getInspectionStart(inspector, {
        productId: at.crate,
        locationId: at.area,
      });
      expect(start?.origins.map((each) => each.origin)).toEqual(["OTHER"]);
      const other = await quality.startInspection(inspector, {
        productId: at.crate,
        locationId: at.area,
        origin: "OTHER",
        quantity: "1",
        idempotencyKey: key(),
      });
      expect(other).toMatchObject({ ok: false });
      expect(await quality.listInspections(inspector)).toBeTruthy();
      const view = await quality.getInspection(inspector, producedVerification);
      expect(view?.report).toBeNull();
      expect(await quality.reportVerifications(inspector, at.reportId)).toEqual(
        [],
      );
      quality.qualityApprovalTypes(NO_PRODUCED_ORIGIN);
    });
    const owner = at.owner;
    await log.during(() =>
      quality.getQualityIndicators(owner, { preset: "30d" }),
    );
    expect(log.count()).toBeGreaterThan(10);
    expect(log.naming(tables)).toEqual([]);
  });

  it("decides a verification of quarantine with the empty port without reading Producción", async () => {
    const at = await produced();
    const moved = await changeStockStatus(at.owner, {
      productId: at.board,
      locationId: at.shelf,
      from: "AVAILABLE",
      to: "QUARANTINE",
      quantity: "5",
      reason: "Revisar",
      idempotencyKey: key(),
    });
    if (!moved.ok) throw new Error(JSON.stringify(moved));
    const inspector = await member(at.owner.organizationId, [
      "quality_inspector",
    ]);
    const log = recordStatements();
    const started = await log.during(() =>
      quality.startInspection(
        inspector,
        {
          productId: at.board,
          locationId: at.shelf,
          status: "QUARANTINE",
          origin: "OTHER",
          quantity: "5",
          idempotencyKey: key(),
        },
        NO_PRODUCED_ORIGIN,
      ),
    );
    expect(started).toMatchObject({ ok: true });
    if (!started.ok) return;
    const decided = await log.during(() =>
      quality.decideInspection(
        inspector,
        {
          inspectionId: started.inspectionId,
          idempotencyKey: key(),
          outcomes: [{ status: "AVAILABLE", quantity: "5" }],
        },
        NO_PRODUCED_ORIGIN,
      ),
    );
    expect(decided).toMatchObject({ ok: true });
    expect(log.naming(productionTables())).toEqual([]);
  });
});

describe("a company with Producción and no port fails closed", () => {
  it("offers nothing produced, lets «Otro» take nothing in inspection and decides nothing produced", async () => {
    const at = await produced();
    const inspector = await member(at.owner.organizationId, [
      "quality_inspector",
    ]);
    const inspectionId = await startProduced(inspector, at);
    const fresh = await produced();
    const freshInspector = await member(fresh.owner.organizationId, [
      "quality_inspector",
    ]);
    for (const port of [undefined, NO_PRODUCED_ORIGIN]) {
      const start = await quality.getInspectionStart(
        freshInspector,
        { productId: fresh.crate, locationId: fresh.area },
        port,
      );
      expect(start?.origins).toEqual([
        expect.objectContaining({ origin: "OTHER", pending: "0" }),
      ]);
      expect(
        await quality.startInspection(
          freshInspector,
          {
            productId: fresh.crate,
            locationId: fresh.area,
            origin: "OTHER",
            quantity: "1",
            idempotencyKey: key(),
          },
          port,
        ),
      ).toMatchObject({ ok: false });
      expect(
        await quality.decideInspection(
          inspector,
          {
            inspectionId,
            idempotencyKey: key(),
            outcomes: [{ status: "AVAILABLE", quantity: "10" }],
          },
          port,
        ),
      ).toMatchObject({ ok: false, reason: "not_allowed" });
    }
    const still = await db.qualityInspection.findFirstOrThrow({
      where: { id: inspectionId },
      select: { state: true },
    });
    expect(still.state).toBe("OPEN");
  });
});

describe("the port of each company sees only its own rows", () => {
  it("never counts, lists or describes what belongs to another company", async () => {
    const [a, b] = await Promise.all([produced(), produced()]);
    const clientA = forOrganization(a.owner.organizationId);
    const slotB = { productId: b.crate, locationId: b.area, lotId: null };
    expect(await producedOrigin.pendingOf(clientA, slotB)).toEqual([]);
    expect(
      await producedOrigin.listOf(clientA, slotB, { after: null, take: 50 }),
    ).toEqual([]);
    expect(
      await producedOrigin.describe(clientA, a.owner, b.lineId),
    ).toBeNull();
    expect(await producedOrigin.lineWaitOf(clientA, b.reportId)).toBeNull();
    expect(await producedOrigin.outputsOf(clientA, b.reportId)).toEqual([]);
    const reported = await producedOrigin.reportedAtOf(clientA, [
      a.lineId,
      b.lineId,
    ]);
    expect([...reported.keys()]).toEqual([a.lineId]);

    const slotA = { productId: a.crate, locationId: a.area, lotId: null };
    expect(
      (await producedOrigin.pendingOf(clientA, slotA)).map((x) => x.lineId),
    ).toEqual([a.lineId]);
    expect(
      (await producedOrigin.outputsOf(clientA, a.reportId)).map(
        (x) => x.lineId,
      ),
    ).toEqual([a.lineId]);
  });
});

describe("the notice of a decision lives in its transaction", () => {
  const noticesOf = (organizationId: string, href: string) =>
    db.notification.findMany({
      where: { organizationId, href, typeKey: "production.output_verified" },
      select: { recipientUserId: true },
    });

  it("leaves one notice for who reported, none for who decided, once", async () => {
    const at = await produced();
    const inspector = await member(at.owner.organizationId, [
      "quality_inspector",
    ]);
    const inspectionId = await startProduced(inspector, at);
    const decideKey = key();
    const decision = {
      inspectionId,
      idempotencyKey: decideKey,
      outcomes: [{ status: "AVAILABLE", quantity: "10" }],
    };
    expect(
      await quality.decideInspection(inspector, decision, producedOrigin),
    ).toMatchObject({ ok: true });
    const href = `/calidad/verificaciones/${inspectionId}`;
    expect(await noticesOf(at.owner.organizationId, href)).toEqual([
      { recipientUserId: at.owner.userId },
    ]);
    expect(
      await quality.decideInspection(inspector, decision, producedOrigin),
    ).toMatchObject({ ok: true, repeated: true });
    expect(await noticesOf(at.owner.organizationId, href)).toHaveLength(1);
  });

  it("leaves no notice when the decision is undone after it", async () => {
    const at = await produced();
    const inspector = await member(at.owner.organizationId, [
      "quality_inspector",
    ]);
    const inspectionId = await startProduced(inspector, at);
    let told = 0;
    const failing: ProducedOrigin = {
      ...producedOrigin,
      verified: async (tx, fact) => {
        await producedOrigin.verified(tx, fact);
        told += 1;
        throw new Error("después del aviso");
      },
    };
    await expect(
      quality.decideInspection(
        inspector,
        {
          inspectionId,
          idempotencyKey: key(),
          outcomes: [{ status: "AVAILABLE", quantity: "10" }],
        },
        failing,
      ),
    ).rejects.toThrow("después del aviso");
    expect(told).toBe(1);
    expect(
      await noticesOf(
        at.owner.organizationId,
        `/calidad/verificaciones/${inspectionId}`,
      ),
    ).toEqual([]);
    const still = await db.qualityInspection.findFirstOrThrow({
      where: { id: inspectionId },
      select: { state: true },
    });
    expect(still.state).toBe("OPEN");
  });

  it("with the empty port nothing produced is decided and nobody is told", async () => {
    const at = await produced();
    const inspector = await member(at.owner.organizationId, [
      "quality_inspector",
    ]);
    const inspectionId = await startProduced(inspector, at);
    expect(
      await quality.decideInspection(
        inspector,
        {
          inspectionId,
          idempotencyKey: key(),
          outcomes: [{ status: "AVAILABLE", quantity: "10" }],
        },
        NO_PRODUCED_ORIGIN,
      ),
    ).toMatchObject({ ok: false, reason: "not_allowed" });
    expect(
      await noticesOf(
        at.owner.organizationId,
        `/calidad/verificaciones/${inspectionId}`,
      ),
    ).toEqual([]);
  });
});

describe("the port only reads and opens no new way in", () => {
  it("its reading methods write nothing anywhere", async () => {
    const at = await produced();
    const client = forOrganization(at.owner.organizationId);
    const before = await snapshot(at.owner.organizationId);
    const slot = { productId: at.crate, locationId: at.area, lotId: null };
    await producedOrigin.pendingOf(client, slot);
    await producedOrigin.listOf(client, slot, { after: null, take: 50 });
    await producedOrigin.describe(client, at.owner, at.lineId);
    await producedOrigin.lineWaitOf(client, at.reportId);
    await producedOrigin.outputsOf(client, at.reportId);
    await producedOrigin.reportedAtOf(client, [at.lineId]);
    expect(await snapshot(at.owner.organizationId)).toEqual(before);
  });

  it("describes with a closed set of fields, without costs", async () => {
    const at = await produced();
    const described = await producedOrigin.describe(
      forOrganization(at.owner.organizationId),
      at.owner,
      at.lineId,
    );
    expect(Object.keys(described ?? {}).sort()).toEqual(
      ["href", "label", "photos", "reportId", "reportedBy"].sort(),
    );
    const lines = await producedOrigin.listOf(
      forOrganization(at.owner.organizationId),
      { productId: at.crate, locationId: at.area, lotId: null },
      { after: null, take: 50 },
    );
    expect(Object.keys(lines[0] ?? {}).sort()).toEqual(
      [
        "areaLocationId",
        "label",
        "lineId",
        "quantity",
        "reportId",
        "reportedBy",
      ].sort(),
    );
  });

  it("is never called for someone without the permission of the service", async () => {
    const at = await produced();
    const inspectionId = await startProduced(at.owner, at);
    const outsider = await member(at.owner.organizationId, ["buyer"]);
    const { spied, calls } = spyOn(producedOrigin);
    const tries: Promise<unknown>[] = [
      quality.getInspectionStart(
        outsider,
        { productId: at.crate, locationId: at.area },
        spied,
      ),
      quality.startInspection(
        outsider,
        {
          productId: at.crate,
          locationId: at.area,
          origin: "PRODUCTION",
          lineId: at.lineId,
          idempotencyKey: key(),
        },
        spied,
      ),
      quality.getInspection(outsider, inspectionId, spied),
      quality.decideInspection(
        outsider,
        {
          inspectionId,
          idempotencyKey: key(),
          outcomes: [{ status: "AVAILABLE", quantity: "10" }],
        },
        spied,
      ),
      quality.reportVerifications(outsider, at.reportId, spied),
      quality.getQualityIndicators(outsider, {}, spied),
    ];
    await Promise.allSettled(tries);
    expect(calls).toEqual([]);
  });
});
