import { afterAll, afterEach, describe, expect, it } from "vitest";

import { newId } from "@/lib";
import {
  acceptTask,
  addFacilityTransferLine,
  applyCount,
  captureCount,
  deliverTask,
  pickUpTask,
  reconcileStock,
  receiveFacilityTransfer,
  createCountProgram,
  createFacilityTransfer,
  createPendingPutawayTasks,
  createOutboundOrder,
  createWave,
  PICKING_MODE,
  setOutboundLine,
  generateTodayCounts,
  packStock,
  registerEntry,
  replenishNow,
  saveReplenishmentRule,
  sendFacilityTransfer,
  startPacking,
  updateCountProgram,
} from "@/modules/inventory";
import { createInvitation, setMemberScope } from "@/platform/authorization";
import { deactivateModule } from "@/platform/billing";
import { moduleRegistry, operationSettings } from "@/modules/registry";
import { updateOperationSetting } from "@/platform/settings";
import { createProduct } from "@/platform/catalog";
import {
  getEntitlements,
  invalidateEntitlements,
} from "@/platform/entitlements";
import {
  archiveFacility,
  archiveLocation,
  createFacility,
  createLocation,
  editLocation,
  moveLocation,
  reactivateFacility,
  restoreLocation,
  saveLocationLevels,
  setLocationLimits,
  switchFacility,
} from "@/platform/locations";
import { db } from "@/server";

import { companyWith, memberWith, type Actor } from "../setup/modules";

const MODULE_CODES = [
  "module_not_contracted",
  "module_read_only",
  "module_lapsed",
];

async function refused(call: () => Promise<unknown>): Promise<boolean> {
  try {
    const result = (await call()) as { ok?: boolean } | null;
    return result !== null && typeof result === "object" && result.ok === false;
  } catch (error) {
    const code = (error as { code?: string }).code ?? "";
    return MODULE_CODES.includes(code);
  }
}

async function footprint(organizationId: string) {
  const where = { organizationId };
  const [
    facilities,
    archivedFacilities,
    locations,
    archivedLocations,
    levels,
    capacities,
    restrictions,
    scopes,
    transfers,
    transferLines,
    sentTransfers,
    rules,
    programs,
    counts,
    containers,
    waves,
    tasks,
    audit,
  ] = await Promise.all([
    db.facility.count({ where }),
    db.facility.count({ where: { ...where, archivedAt: { not: null } } }),
    db.location.count({ where }),
    db.location.count({ where: { ...where, archivedAt: { not: null } } }),
    db.locationLevel.count({ where }),
    db.locationCapacity.count({ where }),
    db.locationRestriction.count({ where }),
    db.membershipScope.count({ where }),
    db.facilityTransfer.count({ where }),
    db.facilityTransferLine.count({ where }),
    db.facilityTransfer.count({ where: { ...where, status: "SENT" } }),
    db.replenishmentRule.count({ where }),
    db.countProgram.count({ where }),
    db.stockCount.count({ where }),
    db.container.count({ where }),
    db.pickWave.count({ where }),
    db.warehouseTask.count({ where }),
    db.auditEvent.count({ where }),
  ]);
  return {
    facilities,
    archivedFacilities,
    locations,
    archivedLocations,
    levels,
    capacities,
    restrictions,
    scopes,
    transfers,
    transferLines,
    sentTransfers,
    rules,
    programs,
    counts,
    containers,
    waves,
    tasks,
    audit,
  };
}

async function location(actor: Actor, name: string, extra = {}) {
  const made = await createLocation(actor, { level: 1, name, ...extra });
  if (!made.ok) throw new Error(JSON.stringify(made));
  return made.locationId;
}

async function setUp() {
  const owner = await companyWith(["inventory", "warehouse"]);
  const main = (await db.facility.findFirstOrThrow({
    where: { organizationId: owner.organizationId, isDefault: true },
    select: { id: true },
  }))!.id;
  const zone = await location(owner, "Zona A");
  const other = await location(owner, "Zona B");
  const shelf = await location(owner, "Estante", { level: 2, parentId: zone });
  const picking = await location(owner, "Surtido", {
    level: 2,
    parentId: zone,
    type: "PICKING",
  });
  const picking2 = await location(owner, "Surtido 2", {
    level: 2,
    parentId: zone,
    type: "PICKING",
  });
  const gone = await location(owner, "Vieja");
  await archiveLocation(owner, gone);
  const second = await createFacility(owner, { name: "Bodega B", code: "B" });
  if (!second.ok) throw new Error(JSON.stringify(second));
  const third = await createFacility(owner, { name: "Bodega C", code: "C" });
  if (!third.ok) throw new Error(JSON.stringify(third));
  await archiveFacility(owner, third.facilityId);
  const product = await createProduct(owner, {
    sku: `LL-${newId().slice(-6)}`,
    name: "Artículo",
  });
  if (!product.ok) throw new Error(JSON.stringify(product));
  const entered = await registerEntry(owner, {
    productId: product.productId,
    locationId: shelf,
    quantity: "10",
    acceptRepeat: true,
  });
  if (!entered.ok) throw new Error(JSON.stringify(entered));
  const spare = await createProduct(owner, {
    sku: `LL2-${newId().slice(-6)}`,
    name: "Otro artículo",
  });
  if (!spare.ok) throw new Error(JSON.stringify(spare));
  const enteredSpare = await registerEntry(owner, {
    productId: spare.productId,
    locationId: shelf,
    quantity: "4",
    acceptRepeat: true,
  });
  if (!enteredSpare.ok) throw new Error(JSON.stringify(enteredSpare));
  const general = (await db.location.findFirstOrThrow({
    where: {
      organizationId: owner.organizationId,
      facilityId: main,
      isDefault: true,
    },
    select: { id: true },
  }))!.id;
  const waiting = await registerEntry(owner, {
    productId: product.productId,
    locationId: general,
    quantity: "3",
    acceptRepeat: true,
  });
  if (!waiting.ok) throw new Error(JSON.stringify(waiting));
  for (const [key, value] of [
    ["inventory.putaway.mode", "tasks"],
    ["inventory.containers.mode", "on"],
  ]) {
    await db.organizationSetting.create({
      data: {
        id: newId(),
        organizationId: owner.organizationId,
        key: key!,
        value: value!,
        updatedByUserId: owner.userId,
      },
    });
  }
  const sku = (await db.product.findUniqueOrThrow({
    where: { id: product.productId },
    select: { sku: true },
  }))!.sku;
  const rule = await saveReplenishmentRule(owner, {
    productCode: sku,
    locationId: picking,
    minQuantity: "2",
    maxQuantity: "5",
  });
  if (!rule.ok) throw new Error(JSON.stringify(rule));
  const program = await createCountProgram(owner, {
    name: "Programa",
    basis: "EVEN",
    everyDays: "3",
    locationsPerDay: "2",
  });
  if (!program.ok) throw new Error(JSON.stringify(program));
  const draft = await createFacilityTransfer(owner, {
    toFacilityId: second.facilityId,
    idempotencyKey: newId(),
  });
  if (!draft.ok) throw new Error(JSON.stringify(draft));
  const line = await addFacilityTransferLine(owner, {
    transferId: draft.transferId,
    productId: product.productId,
    source: shelf,
    quantity: "1",
  });
  if (!line.ok) throw new Error(JSON.stringify(line));
  const worker = await memberWith(owner.organizationId, ["operator"]);
  const levels = await db.locationLevel.findMany({
    where: { organizationId: owner.organizationId, facilityId: main },
    orderBy: { depth: "asc" },
    select: { id: true, name: true },
  });
  return {
    owner,
    main,
    zone,
    other,
    shelf,
    picking,
    gone,
    second: second.facilityId,
    archived: third.facilityId,
    product: product.productId,
    spare: spare.productId,
    picking2,
    sku,
    program: program.programId,
    transfer: draft.transferId,
    worker: worker.userId,
    levels,
  };
}

type World = Awaited<ReturnType<typeof setUp>>;

const points = (w: World): Record<string, () => Promise<unknown>> => ({
  createFacility: () =>
    createFacility(w.owner, { name: "Bodega D", code: "D" }),
  reactivateFacility: () => reactivateFacility(w.owner, w.archived),
  createLocation: () =>
    createLocation(w.owner, { level: 1, name: "Zona nueva" }),
  editLocation: () => editLocation(w.owner, w.shelf, { name: "Estante 2" }),
  setLocationLimits: () =>
    setLocationLimits(w.owner, w.shelf, { maxUnits: "50" }),
  moveLocation: () => moveLocation(w.owner, w.shelf, { parentId: w.other }),
  restoreLocation: () => restoreLocation(w.owner, w.gone),
  saveLocationLevels: () =>
    saveLocationLevels(w.owner, {
      levels: [...w.levels, { name: "Nivel nuevo" }],
    }),
  setMemberScope: () =>
    setMemberScope(w.owner.organizationId, w.owner.userId, {
      userId: w.worker,
      facilities: [{ facilityId: w.main, zoneIds: [w.zone] }],
    }),
  createFacilityTransfer: () =>
    createFacilityTransfer(w.owner, {
      toFacilityId: w.second,
      idempotencyKey: newId(),
    }),
  addFacilityTransferLine: () =>
    addFacilityTransferLine(w.owner, {
      transferId: w.transfer,
      productId: w.spare,
      source: w.shelf,
      quantity: "1",
    }),
  sendFacilityTransfer: () =>
    sendFacilityTransfer(w.owner, {
      transferId: w.transfer,
      idempotencyKey: newId(),
    }),
  saveReplenishmentRule: () =>
    saveReplenishmentRule(w.owner, {
      productCode: w.sku,
      locationId: w.picking2,
      minQuantity: "3",
      maxQuantity: "6",
    }),
  replenishNow: () => replenishNow(w.owner),
  createCountProgram: () =>
    createCountProgram(w.owner, {
      name: "Otro programa",
      basis: "EVEN",
      everyDays: "3",
      locationsPerDay: "2",
    }),
  updateCountProgram: () =>
    updateCountProgram(w.owner, w.program, {
      name: "Programa cambiado",
      basis: "EVEN",
      everyDays: "5",
      locationsPerDay: "2",
    }),
  generateTodayCounts: () => generateTodayCounts(w.owner, w.program),
  createPendingPutawayTasks: () => createPendingPutawayTasks(w.owner),
  packStock: () =>
    packStock(w.owner, {
      locationId: w.shelf,
      productId: w.product,
      quantity: "2",
    }),
});

afterEach(() => invalidateEntitlements());
afterAll(() => db.$disconnect());

describe("the second key of Almacén avanzado at each creation point (MOD-C1, ADR 0110, 3.6)", () => {
  it("each point is refused before writing in a company without the module", async () => {
    const owner = await companyWith(["inventory"]);
    const calls: Record<string, () => Promise<unknown>> = {
      createFacility: () => createFacility(owner, { name: "B", code: "B" }),
      switchFacility: () => switchFacility(owner, newId()),
      createLocation: () => createLocation(owner, { level: 1, name: "Zona" }),
      replenishNow: () => replenishNow(owner),
      createPendingPutawayTasks: () => createPendingPutawayTasks(owner),
      packStock: () => packStock(owner, {} as never),
      startPacking: () => startPacking(owner, newId()),
      createWave: () => createWave(owner, { orderIds: [newId()] }),
      createFacilityTransfer: () =>
        createFacilityTransfer(owner, {
          toFacilityId: newId(),
          idempotencyKey: newId(),
        }),
      createCountProgram: () =>
        createCountProgram(owner, {
          name: "Programa",
          basis: "EVEN",
          everyDays: "3",
          locationsPerDay: "2",
        }),
    };
    const before = await footprint(owner.organizationId);
    for (const [name, call] of Object.entries(calls)) {
      expect(await refused(call), name).toBe(true);
    }
    expect(await footprint(owner.organizationId)).toEqual(before);
  }, 120_000);

  it("each point decides inside its transaction when the process still remembers the module in use", async () => {
    const results: Record<string, boolean> = {};
    for (const name of Object.keys(points({} as World))) {
      const w = await setUp();
      expect(
        (await getEntitlements(w.owner.organizationId)).hasModule("warehouse"),
      ).toBe(true);
      await db.entitlement.updateMany({
        where: {
          organizationId: w.owner.organizationId,
          kind: "MODULE",
          key: "warehouse",
        },
        data: {
          validFrom: new Date(Date.now() - 60_000),
          validUntil: new Date(Date.now() - 1_000),
        },
      });
      const before = await footprint(w.owner.organizationId);
      results[name] = await refused(points(w)[name]!);
      expect(await footprint(w.owner.organizationId), name).toEqual(before);
    }
    expect(Object.entries(results).filter(([, ok]) => !ok)).toEqual([]);
  }, 600_000);

  it("with the module in use, the same calls do their work", async () => {
    const failed: string[] = [];
    for (const name of Object.keys(points({} as World))) {
      const w = await setUp();
      if (await refused(points(w)[name]!)) failed.push(name);
    }
    expect(failed).toEqual([]);
  }, 600_000);

  it("with the right lapsed, what was started still finishes and nothing new starts (freeze)", async () => {
    const w = await setUp();
    expect(
      await sendFacilityTransfer(w.owner, {
        transferId: w.transfer,
        idempotencyKey: newId(),
      }),
    ).toMatchObject({ ok: true });
    expect(await createPendingPutawayTasks(w.owner)).toMatchObject({
      ok: true,
    });
    const task = await db.warehouseTask.findFirstOrThrow({
      where: {
        organizationId: w.owner.organizationId,
        kind: "PUTAWAY",
        status: "PENDING",
      },
      select: { id: true, toLocationId: true },
    });
    const target = await db.location.findUniqueOrThrow({
      where: { id: task.toLocationId },
      select: { name: true },
    });
    expect(await generateTodayCounts(w.owner, w.program)).toMatchObject({
      ok: true,
    });
    const count = await db.stockCount.findFirstOrThrow({
      where: { organizationId: w.owner.organizationId, programId: w.program },
      select: { id: true, locationId: true },
    });
    expect((await switchFacility(w.owner, w.second)).ok).toBe(true);
    const dock = await createLocation(w.owner, { level: 1, name: "Andén" });
    if (!dock.ok) throw new Error(JSON.stringify(dock));

    await db.entitlement.updateMany({
      where: {
        organizationId: w.owner.organizationId,
        kind: "MODULE",
        key: "warehouse",
      },
      data: {
        validFrom: new Date(Date.now() - 60_000),
        validUntil: new Date(Date.now() - 1_000),
      },
    });
    invalidateEntitlements(w.owner.organizationId);

    const line = await db.facilityTransferLine.findFirstOrThrow({
      where: { transferId: w.transfer },
      select: { id: true },
    });
    expect(
      await receiveFacilityTransfer(w.owner, {
        transferId: w.transfer,
        locationId: dock.locationId,
        idempotencyKey: newId(),
        lines: [{ lineId: line.id, quantity: "1" }],
      }),
    ).toMatchObject({ ok: true });
    expect((await switchFacility(w.owner, w.main)).ok).toBe(true);

    expect(await acceptTask(w.owner, task.id)).toMatchObject({ ok: true });
    expect(await pickUpTask(w.owner, task.id, {})).toMatchObject({ ok: true });
    expect(
      await deliverTask(w.owner, task.id, {
        locationCode: target.name,
        acceptCapacity: true,
      }),
    ).toMatchObject({ ok: true });

    const there = await db.stockBalance.findMany({
      where: {
        organizationId: w.owner.organizationId,
        locationId: count.locationId,
        status: "AVAILABLE",
      },
      select: { productId: true, quantity: true },
    });
    for (const row of there) {
      expect(
        await captureCount(w.owner, {
          countId: count.id,
          productId: row.productId,
          quantity: row.quantity.toString(),
        }),
      ).toMatchObject({ ok: true });
    }
    expect(
      await applyCount(w.owner, { countId: count.id, reason: "Conteo" }),
    ).toMatchObject({ ok: true });

    expect(
      await refused(() =>
        createFacilityTransfer(w.owner, {
          toFacilityId: w.second,
          idempotencyKey: newId(),
        }),
      ),
    ).toBe(true);
    expect(await refused(() => createPendingPutawayTasks(w.owner))).toBe(true);
    expect(await refused(() => generateTodayCounts(w.owner, w.program))).toBe(
      true,
    );
    expect(await reconcileStock(w.owner.organizationId)).toEqual([]);
  }, 180_000);
});

describe("the second key against a removal while the operation waits (MOD-C1, ADR 0110, 10.3)", () => {
  async function whileHoldingProduct(
    w: World,
    call: () => Promise<unknown>,
    end: "now" | "during",
  ) {
    const ends =
      end === "now" ? new Date(Date.now() + 400) : new Date(Date.now() + 1_500);
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    const holder = db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM product WHERE id IN (${w.product}, ${w.spare}) FOR UPDATE`;
        await held;
      },
      { timeout: 30_000 },
    );
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(
      (await getEntitlements(w.owner.organizationId)).hasModule("warehouse"),
    ).toBe(true);
    const before = await footprint(w.owner.organizationId);
    const outcome = refused(call);
    await new Promise((resolve) => setTimeout(resolve, 150));
    await db.entitlement.updateMany({
      where: {
        organizationId: w.owner.organizationId,
        kind: "MODULE",
        key: "warehouse",
      },
      data: { validFrom: new Date(Date.now() - 60_000), validUntil: ends },
    });
    await new Promise((resolve) =>
      setTimeout(resolve, Math.max(0, ends.getTime() - Date.now()) + 200),
    );
    release();
    await holder;
    expect(await outcome).toBe(true);
    expect(await footprint(w.owner.organizationId)).toEqual(before);
  }

  for (const end of ["now", "during"] as const) {
    it(`sending a transfer, saving a replenishment rule and packing refuse after waiting for the product (${end})`, async () => {
      for (const name of [
        "sendFacilityTransfer",
        "saveReplenishmentRule",
        "packStock",
      ]) {
        const w = await setUp();
        await whileHoldingProduct(w, points(w)[name]!, end);
      }
    }, 120_000);
  }

  for (const end of ["now", "during"] as const) {
    it(`creating a wave refuses after waiting for the product of its orders, and releases nothing (${end})`, async () => {
      const w = await setUp();
      const mode = await updateOperationSetting(
        w.owner,
        operationSettings,
        PICKING_MODE.key,
        "waves",
      );
      if (!mode.ok) throw new Error(JSON.stringify(mode));
      const order = await createOutboundOrder(w.owner, {
        recipient: "Sucursal",
        priority: "NORMAL",
      });
      if (!order.ok) throw new Error(JSON.stringify(order));
      const line = await setOutboundLine(w.owner, order.orderId, {
        productId: w.product,
        quantity: "2",
      });
      if (!line.ok) throw new Error(JSON.stringify(line));
      await whileHoldingProduct(
        w,
        () => createWave(w.owner, { orderIds: [order.orderId] }),
        end,
      );
      expect(
        await db.outboundOrder.findUniqueOrThrow({
          where: { id: order.orderId },
          select: { status: true },
        }),
      ).toEqual({ status: "DRAFT" });
      expect(
        await db.stockReservation.count({
          where: { organizationId: w.owner.organizationId },
        }),
      ).toBe(0);
    }, 60_000);
  }

  it("limiting someone to zones and removing Almacén avanzado at once end in one of the two orders", async () => {
    for (let round = 0; round < 4; round += 1) {
      const w = await setUp();
      const [scope, removed] = await Promise.all([
        setMemberScope(w.owner.organizationId, w.owner.userId, {
          userId: w.worker,
          facilities: [{ facilityId: w.main, zoneIds: [w.zone] }],
        }),
        deactivateModule(moduleRegistry, {
          organizationId: w.owner.organizationId,
          moduleId: "warehouse",
          actorUserId: null,
        }),
      ]);
      expect(removed).toMatchObject({ ok: true });
      const rows = await db.membershipScope.count({
        where: {
          organizationId: w.owner.organizationId,
          locationId: { not: null },
        },
      });
      if (scope.ok) {
        expect(rows).toBeGreaterThan(0);
      } else {
        expect(scope).toMatchObject({ reason: "zones_need_module" });
        expect(rows).toBe(0);
      }
      invalidateEntitlements(w.owner.organizationId);
    }
  }, 120_000);

  it("creation points racing a removal never deadlock: each one is done or refused for the module", async () => {
    for (let round = 0; round < 3; round += 1) {
      const w = await setUp();
      const racing = [
        "createLocation",
        "createFacilityTransfer",
        "addFacilityTransferLine",
        "saveReplenishmentRule",
        "createCountProgram",
        "updateCountProgram",
        "setLocationLimits",
        "packStock",
      ];
      const outcomes = await Promise.allSettled([
        deactivateModule(moduleRegistry, {
          organizationId: w.owner.organizationId,
          moduleId: "warehouse",
          actorUserId: null,
        }),
        ...racing.map((name) => points(w)[name]!()),
      ]);
      for (const [at, outcome] of outcomes.entries()) {
        if (outcome.status === "rejected") {
          const code = (outcome.reason as { code?: string }).code ?? "";
          expect(
            MODULE_CODES,
            `${racing[at - 1]}: ${String(outcome.reason)}`,
          ).toContain(code);
        }
      }
      expect(outcomes[0]).toMatchObject({
        status: "fulfilled",
        value: { ok: true },
      });
      invalidateEntitlements(w.owner.organizationId);
      expect(await reconcileStock(w.owner.organizationId)).toEqual([]);
    }
  }, 180_000);
});

describe("inviting limited to zones without Almacén avanzado (MOD-C1, ADR 0110, 3.6)", () => {
  it("refuses zones and allows whole warehouses", async () => {
    const w = await setUp();
    expect(
      await deactivateModule(moduleRegistry, {
        organizationId: w.owner.organizationId,
        moduleId: "warehouse",
        actorUserId: null,
      }),
    ).toMatchObject({ ok: true });
    invalidateEntitlements(w.owner.organizationId);
    const zones = await createInvitation(
      w.owner.organizationId,
      w.owner.userId,
      {
        email: `zonas.${newId()}@example.test`,
        roles: ["warehouse"],
        facilities: [{ facilityId: w.main, zoneIds: [w.zone] }],
      },
    );
    expect(zones).toMatchObject({
      ok: false,
      fieldErrors: { scope: expect.stringContaining("Almacén avanzado") },
    });
    expect(
      await db.invitation.count({
        where: { organizationId: w.owner.organizationId },
      }),
    ).toBe(0);
    expect(
      await createInvitation(w.owner.organizationId, w.owner.userId, {
        email: `almacen.${newId()}@example.test`,
        roles: ["warehouse"],
        facilities: [{ facilityId: w.main }],
      }),
    ).toMatchObject({ ok: true });
  }, 60_000);
});
