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
  createWave,
  generateTodayCounts,
  packStock,
  registerEntry,
  replenishNow,
  saveReplenishmentRule,
  sendFacilityTransfer,
  startPacking,
  updateCountProgram,
} from "@/modules/inventory";
import { setMemberScope } from "@/platform/authorization";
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
