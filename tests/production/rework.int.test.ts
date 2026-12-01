import { afterAll, afterEach, describe, expect, it } from "vitest";

import { newId } from "@/lib";
import {
  changeStockStatus,
  disposeStock,
  registerEntry,
} from "@/modules/inventory";
import {
  cancelProductionOrder,
  closeProductionOrder,
  createReworkOrder,
  getProductionOrder,
  getReportPreview,
  getReworkDraft,
  listReworkSources,
  releaseProductionOrder,
  reportMaterialScrap,
  reportProduction,
  reverseProductionReport,
  updateReworkOrder,
  type ProductionActor,
} from "@/modules/production";
import { decideInspection, startInspection } from "@/modules/quality";
import { invalidateEntitlements } from "@/platform/entitlements";
import { db } from "@/server";

import {
  balanced,
  company,
  linesOf,
  member,
  order,
  place,
  product,
  recipe,
  setting,
} from "../setup/production";

afterEach(() => invalidateEntitlements());
afterAll(() => db.$disconnect());

const key = () => newId();

async function enterAt(
  actor: ProductionActor,
  productId: string,
  locationId: string,
  quantity: string,
  extra: {
    unitCost?: string;
    serials?: string;
    lotCode?: string;
    lotExpiresOn?: string;
  } = {},
) {
  const entered = await registerEntry(actor, {
    productId,
    locationId,
    quantity,
    acceptRepeat: true,
    ...extra,
  });
  if (!entered.ok) throw new Error(JSON.stringify(entered));
}

async function toState(
  actor: ProductionActor,
  input: {
    productId: string;
    from: string;
    to: string;
    quantity: string;
    locationId: string;
    toLocationId?: string;
    serials?: string;
    lotId?: string;
  },
) {
  return changeStockStatus(actor, {
    reason: "Revisión",
    idempotencyKey: key(),
    acceptCapacity: true,
    ...input,
  });
}

const sourceKey = (
  productId: string,
  locationId: string,
  status: string,
  lotId: string | null = null,
) => [productId, locationId, status, lotId ?? ""].join(".");

const valueOf = async (productId: string) =>
  (
    await db.productCost.findFirstOrThrow({ where: { productId } })
  ).stockValue.toString();

const stockOf = async (organizationId: string, productId: string) =>
  (
    await db.stockBalance.findMany({
      where: { organizationId, productId, quantity: { gt: 0 } },
      select: { locationId: true, status: true, quantity: true },
      orderBy: [{ status: "asc" }, { locationId: "asc" }],
    })
  ).map((row) => ({
    locationId: row.locationId,
    status: row.status,
    quantity: row.quantity.toString(),
  }));

const heldOf = async (lineId: string) =>
  (
    await db.stockHold.findMany({
      where: {
        sourceType: "production_order_line",
        sourceId: lineId,
        state: "ACTIVE",
      },
      select: { remaining: true, status: true },
    })
  ).map((row) => ({
    remaining: row.remaining.toString(),
    status: row.status,
  }));

async function bench() {
  const { owner, facilityId } = await company();
  await setting(owner, "production.report.photo", "optional");
  const area = await place(owner, "Taller", { type: "PRODUCTION" });
  const shelf = await place(owner, "Rack");
  const repair = await place(owner, "Restauración", { type: "REPAIR" });
  const chair = await product(owner, "Silla");
  const spring = await product(owner, "Resorte");
  await enterAt(owner, chair, shelf, "10", { unitCost: "100" });
  await enterAt(owner, spring, shelf, "50", { unitCost: "5" });
  const sent = await toState(owner, {
    productId: chair,
    from: "AVAILABLE",
    to: "REPAIR",
    quantity: "4",
    locationId: shelf,
    toLocationId: repair,
  });
  if (!sent.ok) throw new Error(JSON.stringify(sent));
  const springSku = (
    await db.product.findFirstOrThrow({ where: { id: spring } })
  ).sku;
  return {
    owner,
    facilityId,
    area,
    shelf,
    repair,
    chair,
    spring,
    springSku,
  };
}

async function rework(
  actor: ProductionActor,
  input: {
    source: string;
    quantity: string;
    area: string;
    parts?: string;
    serials?: string;
  },
) {
  return createReworkOrder(actor, {
    source: input.source,
    quantity: input.quantity,
    areaLocationId: input.area,
    parts: input.parts ?? "",
    serials: input.serials ?? "",
  });
}

describe("rework orders (WMS-29B)", () => {
  it("restores what is in repair with spare parts and adds their value to it", async () => {
    const at = await bench();
    const { owner } = at;
    const sources = await listReworkSources(owner);
    expect(sources.items).toEqual([
      expect.objectContaining({
        key: sourceKey(at.chair, at.repair, "REPAIR"),
        statusLabel: "En restauración",
        freeText: "4 piezas",
      }),
    ]);
    const made = await rework(owner, {
      source: sourceKey(at.chair, at.repair, "REPAIR"),
      quantity: "3",
      area: at.area,
      parts: `${at.springSku} 6`,
    });
    expect(made).toMatchObject({ ok: true });
    if (!made.ok) return;
    const view = await getProductionOrder(owner, made.orderId);
    expect(view).toMatchObject({
      rework: true,
      recipe: null,
      source: { status: "REPAIR", statusLabel: "En restauración" },
      outputs: [{ productId: at.chair, costShare: "100" }],
    });
    const before = await valueOf(at.chair);
    expect(before).toBe("1000");

    const released = await releaseProductionOrder(owner, made.orderId);
    expect(released).toMatchObject({ ok: true });
    const [restored, part] = await linesOf(made.orderId);
    expect(await heldOf(restored!.id)).toEqual([
      { remaining: "3", status: "REPAIR" },
    ]);
    const taken = await toState(owner, {
      productId: at.chair,
      from: "REPAIR",
      to: "AVAILABLE",
      quantity: "2",
      locationId: at.repair,
      toLocationId: at.shelf,
    });
    expect(taken).toMatchObject({ ok: false });

    expect(
      await reportProduction(owner, made.orderId, {
        good: "1",
        bad: "1",
        badReason: "No tenía arreglo",
        idempotencyKey: key(),
      }),
    ).toMatchObject({ ok: false, fieldErrors: { bad: expect.any(String) } });
    const done = await reportProduction(owner, made.orderId, {
      good: "2",
      idempotencyKey: key(),
    });
    expect(done).toMatchObject({ ok: true });
    if (!done.ok) return;
    expect(await stockOf(owner.organizationId, at.chair)).toEqual(
      expect.arrayContaining([
        { locationId: at.shelf, status: "AVAILABLE", quantity: "6" },
        { locationId: at.repair, status: "REPAIR", quantity: "2" },
        { locationId: at.area, status: "INSPECTION", quantity: "2" },
      ]),
    );
    expect(await heldOf(restored!.id)).toEqual([
      { remaining: "1", status: "REPAIR" },
    ]);
    expect(await stockOf(owner.organizationId, at.spring)).toEqual([
      { locationId: at.shelf, status: "AVAILABLE", quantity: "46" },
    ]);
    const reserved = await db.stockReservation.findFirstOrThrow({
      where: { sourceId: part!.id, state: "ACTIVE" },
    });
    expect(reserved.remaining.toString()).toBe("2");
    expect(await valueOf(at.chair)).toBe("1020");

    const output = await db.productionReportLine.findFirstOrThrow({
      where: { reportId: done.reportId, kind: "OUTPUT" },
    });
    const started = await startInspection(owner, {
      productId: at.chair,
      locationId: at.area,
      origin: "PRODUCTION",
      lineId: output.id,
      idempotencyKey: key(),
    });
    expect(started).toMatchObject({ ok: true });
    if (!started.ok) return;
    const decided = await decideInspection(owner, {
      inspectionId: started.inspectionId,
      idempotencyKey: key(),
      outcomes: [{ status: "AVAILABLE", quantity: "2" }],
    });
    expect(decided).toMatchObject({ ok: true });
    expect(await stockOf(owner.organizationId, at.chair)).toEqual(
      expect.arrayContaining([
        { locationId: at.area, status: "AVAILABLE", quantity: "2" },
      ]),
    );
    await balanced(owner.organizationId);
  });

  it("reversing a report puts it back in repair and holds it again", async () => {
    const at = await bench();
    const { owner } = at;
    const made = await rework(owner, {
      source: sourceKey(at.chair, at.repair, "REPAIR"),
      quantity: "3",
      area: at.area,
      parts: `${at.springSku} 3`,
    });
    if (!made.ok) throw new Error(JSON.stringify(made));
    expect((await releaseProductionOrder(owner, made.orderId)).ok).toBe(true);
    const done = await reportProduction(owner, made.orderId, {
      good: "1",
      idempotencyKey: key(),
    });
    if (!done.ok) throw new Error(JSON.stringify(done));
    const back = await reverseProductionReport(
      owner,
      done.reportId,
      "Se reportó de más",
    );
    expect(back).toMatchObject({ ok: true });
    const [restored] = await linesOf(made.orderId);
    expect(
      (await heldOf(restored!.id)).reduce(
        (sum, row) => sum + Number(row.remaining),
        0,
      ),
    ).toBe(3);
    expect(await stockOf(owner.organizationId, at.chair)).toEqual(
      expect.arrayContaining([
        { locationId: at.repair, status: "REPAIR", quantity: "4" },
      ]),
    );
    expect(await valueOf(at.chair)).toBe("1000");
    expect(
      (
        await reportProduction(owner, made.orderId, {
          good: "3",
          idempotencyKey: key(),
        })
      ).ok,
    ).toBe(true);
    await balanced(owner.organizationId);
  });

  it("cancelling or closing lets go of what it holds; what was not restored stays and is decided in Inventario", async () => {
    const at = await bench();
    const { owner } = at;
    const first = await rework(owner, {
      source: sourceKey(at.chair, at.repair, "REPAIR"),
      quantity: "2",
      area: at.area,
    });
    if (!first.ok) throw new Error(JSON.stringify(first));
    expect((await releaseProductionOrder(owner, first.orderId)).ok).toBe(true);
    const cancelled = await cancelProductionOrder(
      owner,
      first.orderId,
      "Ya no se restaura",
    );
    expect(cancelled.ok).toBe(true);
    const [line] = await linesOf(first.orderId);
    expect(await heldOf(line!.id)).toEqual([]);

    const second = await rework(owner, {
      source: sourceKey(at.chair, at.repair, "REPAIR"),
      quantity: "4",
      area: at.area,
    });
    if (!second.ok) throw new Error(JSON.stringify(second));
    expect((await releaseProductionOrder(owner, second.orderId)).ok).toBe(true);
    const [restored] = await linesOf(second.orderId);
    expect(
      await reportMaterialScrap(owner, second.orderId, {
        orderLineId: restored!.id,
        quantity: "1",
        reason: "No tiene arreglo",
        idempotencyKey: key(),
      }),
    ).toMatchObject({ ok: false });
    expect(
      (
        await reportProduction(owner, second.orderId, {
          good: "3",
          idempotencyKey: key(),
        })
      ).ok,
    ).toBe(true);
    const closed = await closeProductionOrder(
      owner,
      second.orderId,
      "Una no tuvo arreglo",
    );
    expect(closed).toMatchObject({ ok: true });
    expect(await heldOf(restored!.id)).toEqual([]);
    const damaged = await toState(owner, {
      productId: at.chair,
      from: "REPAIR",
      to: "DAMAGED",
      quantity: "1",
      locationId: at.repair,
    });
    expect(damaged).toMatchObject({ ok: true });
    const gone = await disposeStock(owner, {
      productId: at.chair,
      locationId: at.repair,
      status: "DAMAGED",
      quantity: "1",
      reason: "Sin arreglo",
      idempotencyKey: key(),
    });
    expect(gone).toMatchObject({ ok: true });
    await balanced(owner.organizationId);
  });

  it("two orders never hold the same pieces, and a draft checks what is free", async () => {
    const at = await bench();
    const { owner } = at;
    const source = sourceKey(at.chair, at.repair, "REPAIR");
    expect(
      await rework(owner, { source, quantity: "5", area: at.area }),
    ).toMatchObject({
      ok: false,
      fieldErrors: { quantity: expect.any(String) },
    });
    const first = await rework(owner, { source, quantity: "3", area: at.area });
    const second = await rework(owner, {
      source,
      quantity: "3",
      area: at.area,
    });
    if (!first.ok || !second.ok) throw new Error("drafts");
    const [a, b] = await Promise.all([
      releaseProductionOrder(owner, first.orderId),
      releaseProductionOrder(owner, second.orderId),
    ]);
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
    const refused = a.ok ? b : a;
    expect(refused).toMatchObject({
      ok: false,
      formError: expect.stringContaining("ya no está completo"),
    });
    expect(
      await rework(owner, {
        source,
        quantity: "1",
        area: at.area,
        parts: `${at.springSku} 2\n${at.springSku} 1`,
      }),
    ).toMatchObject({ ok: false, fieldErrors: { parts: expect.any(String) } });
    await balanced(owner.organizationId);
  });

  it("a draft is saved again with the same product only", async () => {
    const at = await bench();
    const { owner } = at;
    const made = await rework(owner, {
      source: sourceKey(at.chair, at.repair, "REPAIR"),
      quantity: "2",
      area: at.area,
      parts: `${at.springSku} 2`,
    });
    if (!made.ok) throw new Error(JSON.stringify(made));
    const draft = await getReworkDraft(owner, made.orderId);
    expect(draft?.values).toMatchObject({
      quantity: "2",
      parts: `${at.springSku} 2`,
    });
    const saved = await updateReworkOrder(owner, made.orderId, {
      ...draft!.values,
      quantity: "4",
      parts: "",
    });
    expect(saved).toMatchObject({ ok: true });
    expect(await linesOf(made.orderId)).toHaveLength(1);
    const other = await enterSpringInRepair(owner, at);
    expect(
      await updateReworkOrder(owner, made.orderId, {
        ...draft!.values,
        source: other,
      }),
    ).toMatchObject({ ok: false, fieldErrors: { source: expect.any(String) } });
  });

  it("restores units by serial: the same units come back", async () => {
    const at = await bench();
    const { owner } = at;
    const motor = await product(owner, "Motor", { tracking: "SERIAL" });
    await enterAt(owner, motor, at.shelf, "3", {
      unitCost: "200",
      serials: "M-1\nM-2\nM-3",
    });
    const sent = await toState(owner, {
      productId: motor,
      from: "AVAILABLE",
      to: "DAMAGED",
      quantity: "2",
      locationId: at.shelf,
      serials: "M-1\nM-2",
    });
    if (!sent.ok) throw new Error(JSON.stringify(sent));
    const source = sourceKey(motor, at.shelf, "DAMAGED");
    expect(
      await rework(owner, {
        source,
        quantity: "1",
        area: at.area,
        serials: "M-3",
      }),
    ).toMatchObject({
      ok: false,
      fieldErrors: { serials: expect.any(String) },
    });
    const made = await rework(owner, {
      source,
      quantity: "2",
      area: at.area,
      serials: "M-1\nM-2",
      parts: `${at.springSku} 2`,
    });
    if (!made.ok) throw new Error(JSON.stringify(made));
    expect((await releaseProductionOrder(owner, made.orderId)).ok).toBe(true);
    const [restored] = await linesOf(made.orderId);
    expect(
      await reportProduction(owner, made.orderId, {
        good: "1",
        idempotencyKey: key(),
        materialSerials: { [restored!.id]: "M-3" },
      }),
    ).toMatchObject({ ok: false });
    const done = await reportProduction(owner, made.orderId, {
      good: "1",
      idempotencyKey: key(),
      materialSerials: { [restored!.id]: "M-2" },
    });
    expect(done).toMatchObject({ ok: true });
    if (!done.ok) return;
    const unit = await db.serialUnit.findFirstOrThrow({
      where: { productId: motor, serial: "M-2" },
    });
    expect(unit).toMatchObject({ locationId: at.area, status: "INSPECTION" });
    expect(await valueOf(motor)).toBe("605");
    const back = await reverseProductionReport(owner, done.reportId, "Error");
    expect(back).toMatchObject({ ok: true });
    expect(
      await db.serialUnit.findFirstOrThrow({ where: { id: unit.id } }),
    ).toMatchObject({ locationId: at.shelf, status: "DAMAGED" });
    expect(
      await toState(owner, {
        productId: motor,
        from: "DAMAGED",
        to: "AVAILABLE",
        quantity: "1",
        locationId: at.shelf,
        serials: "M-2",
      }),
    ).toMatchObject({ ok: false });
    await balanced(owner.organizationId);
  });

  it("restores what is rejected by lot into a lot of its report", async () => {
    const at = await bench();
    const { owner } = at;
    const table = await product(owner, "Mesa", {
      tracking: "LOT",
      lotExpiry: "OPTIONAL",
    });
    await enterAt(owner, table, at.shelf, "5", {
      unitCost: "50",
      lotCode: "L-7",
      lotExpiresOn: "2030-06-15",
    });
    const lot = await db.lot.findFirstOrThrow({ where: { productId: table } });
    const sent = await toState(owner, {
      productId: table,
      from: "AVAILABLE",
      to: "REJECTED",
      quantity: "2",
      locationId: at.shelf,
      lotId: lot.id,
    });
    if (!sent.ok) throw new Error(JSON.stringify(sent));
    expect(
      await rework(owner, {
        source: sourceKey(table, at.shelf, "REJECTED"),
        quantity: "1",
        area: at.area,
      }),
    ).toMatchObject({ ok: false, fieldErrors: { source: expect.any(String) } });
    const made = await rework(owner, {
      source: sourceKey(table, at.shelf, "REJECTED", lot.id),
      quantity: "2",
      area: at.area,
    });
    if (!made.ok) throw new Error(JSON.stringify(made));
    expect((await releaseProductionOrder(owner, made.orderId)).ok).toBe(true);
    const preview = await getReportPreview(owner, made.orderId);
    expect(preview?.outputs[0]?.defaultExpiry).toBe("2030-06-15");
    const done = await reportProduction(owner, made.orderId, {
      good: "2",
      idempotencyKey: key(),
    });
    expect(done).toMatchObject({ ok: true });
    const made_ = await db.stockBalance.findFirstOrThrow({
      where: { productId: table, locationId: at.area, status: "INSPECTION" },
      include: { lot: true },
    });
    expect(made_.lot?.code).not.toBe("L-7");
    expect(await valueOf(table)).toBe("250");
    await balanced(owner.organizationId);
  });

  it("the base keeps a state to restore from in rework orders only", async () => {
    const at = await bench();
    const { owner } = at;
    const made = await rework(owner, {
      source: sourceKey(at.chair, at.repair, "REPAIR"),
      quantity: "1",
      area: at.area,
    });
    if (!made.ok) throw new Error(JSON.stringify(made));
    const saved = await db.productionOrder.findFirstOrThrow({
      where: { id: made.orderId },
    });
    expect(saved.kind).toBe("REWORK");
    await expect(
      db.productionOrder.update({
        where: { id: made.orderId },
        data: { kind: "PRODUCTION" },
      }),
    ).rejects.toThrow();
    const kit = await product(owner, "Kit");
    await recipe(owner, kit, [[at.spring, "1"]]);
    const normal = await order(owner, kit, at.area, "1");
    await expect(
      db.productionOrderLine.create({
        data: {
          id: newId(),
          organizationId: owner.organizationId,
          orderId: normal,
          lineNumber: 9,
          productId: at.chair,
          quantity: "1",
          unitCode: "piece",
          recipeQuantity: "1",
          sourceStatus: "REPAIR",
          sourceLocationId: at.repair,
        },
      }),
    ).rejects.toThrow(/only a rework order/);
  });

  it("what is out of reach does not exist, nor what is of another company", async () => {
    const at = await bench();
    const { owner, facilityId } = at;
    const zone = await place(owner, "Otra zona");
    const limited = await member(
      owner.organizationId,
      ["production_supervisor"],
      [{ facilityId, locationId: zone }],
    );
    expect((await listReworkSources(limited)).items).toEqual([]);
    expect(
      await rework(limited, {
        source: sourceKey(at.chair, at.repair, "REPAIR"),
        quantity: "1",
        area: at.area,
      }),
    ).toMatchObject({ ok: false });
    const other = await bench();
    expect(
      await rework(other.owner, {
        source: sourceKey(at.chair, at.repair, "REPAIR"),
        quantity: "1",
        area: other.area,
      }),
    ).toMatchObject({ ok: false, fieldErrors: { source: expect.any(String) } });
    const made = await rework(owner, {
      source: sourceKey(at.chair, at.repair, "REPAIR"),
      quantity: "1",
      area: at.area,
    });
    if (!made.ok) throw new Error(JSON.stringify(made));
    expect(await getProductionOrder(other.owner, made.orderId)).toBeNull();
    expect(await getReworkDraft(other.owner, made.orderId)).toBeNull();
    expect(
      await releaseProductionOrder(other.owner, made.orderId),
    ).toMatchObject({ ok: false });
  });
});

async function enterSpringInRepair(
  owner: ProductionActor,
  at: Awaited<ReturnType<typeof bench>>,
) {
  const sent = await toState(owner, {
    productId: at.spring,
    from: "AVAILABLE",
    to: "REPAIR",
    quantity: "1",
    locationId: at.shelf,
    toLocationId: at.repair,
  });
  if (!sent.ok) throw new Error(JSON.stringify(sent));
  return sourceKey(at.spring, at.repair, "REPAIR");
}
