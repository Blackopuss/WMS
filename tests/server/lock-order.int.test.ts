import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { newId } from "@/lib";
import {
  acceptTask,
  askProductionAgain,
  cancelOutboundOrder,
  changeStockStatus,
  confirmPick,
  disposeStock,
  createOutboundOrder,
  createTask,
  deliverTask,
  pickUpTask,
  receiveCustomerReturn,
  reconcileStock,
  reconcileValue,
  registerEntry,
  registerExit,
  registerQuickExit,
  registerTransfer,
  releaseOutboundOrder,
  reserveWhatThereIs,
  setOutboundLine,
  stopWaitingForProduction,
  type InventoryActor,
} from "@/modules/inventory";
import {
  automationCatalog,
  makeToOrder,
  moduleRegistry,
  operationSettings,
} from "@/modules/registry";
import { jobHandlers } from "@/modules/registry/jobs";
import {
  createAutomationRule,
  runAutomationRound,
} from "@/platform/automations";
import { runNextJob } from "@/platform/jobs";
import { setMemberScope } from "@/platform/authorization";
import { provisionCompany } from "@/platform/billing";
import { createProduct } from "@/platform/catalog";
import {
  archiveFacility,
  archiveLocation,
  createFacility,
  createLocation,
  editLocation,
  reactivateFacility,
  setLocationLimits,
  switchFacility,
} from "@/platform/locations";
import { updateOperationSetting } from "@/platform/settings";
import { createOrganization } from "@/platform/tenancy";
import {
  acceptProductionRequest,
  cancelProductionOrder,
  closeProductionOrder,
  createReworkOrder,
  rejectProductionRequest,
  releaseProductionOrder,
  reportMaterialScrap,
  reportProduction,
  reverseProductionReport,
} from "@/modules/production";
import { cancelInspection } from "@/modules/quality";
import { db } from "@/server";

import * as production from "../setup/production";
import { decideInspection, startInspection } from "../setup/quality";

// WMS-76 (ADR 0074): operations that lock the same rows in a different way
// (by the primary key, or through the unique index (organizationId, id))
// used to deadlock. Every case runs the real services at the same time,
// several rounds, and expects no deadlock nor raw error.

const stamp = Date.now();
let counter = 0;
let staff = "";

async function newUser() {
  const user = await db.user.create({
    data: {
      id: newId(),
      name: "Persona",
      email: `candados.${++counter}.${stamp}@example.test`,
      emailVerified: true,
    },
  });
  return user.id;
}

async function company(): Promise<InventoryActor> {
  const owner = await newUser();
  const created = await createOrganization(owner, {
    name: `Empresa candados ${++counter}`,
    timeZone: "",
  });
  if (!created.ok) throw new Error("company setup failed");
  if (!staff) {
    staff = await newUser();
    await db.platformStaff.create({ data: { userId: staff, role: "ADMIN" } });
  }
  const plan = await provisionCompany(
    moduleRegistry,
    staff,
    created.organizationId,
    {
      productLimit: 200,
      users: 10,
      facilities: 200,
      modules: ["inventory", "warehouse", "analytics"],
      validUntil: null,
      reason: "Prueba de candados",
    },
  );
  if (!plan.ok) throw new Error(JSON.stringify(plan));
  return { organizationId: created.organizationId, userId: owner };
}

async function product(actor: InventoryActor) {
  const made = await createProduct(actor, {
    sku: `CND-${++counter}`,
    name: `Producto ${counter}`,
  });
  if (!made.ok) throw new Error(JSON.stringify(made));
  return made.productId;
}

async function shelf(actor: InventoryActor) {
  const made = await createLocation(actor, {
    level: 3,
    name: `Estante ${++counter}`,
  });
  if (!made.ok) throw new Error(JSON.stringify(made));
  return made.locationId;
}

async function enter(
  actor: InventoryActor,
  productId: string,
  locationId: string,
  quantity = "50",
) {
  const done = await registerEntry(actor, {
    productId,
    locationId,
    quantity,
    acceptRepeat: true,
    acceptCapacity: true,
  });
  if (!done.ok) throw new Error(JSON.stringify(done));
}

async function draftOrder(
  actor: InventoryActor,
  productId: string,
  quantity = "1",
) {
  const made = await createOutboundOrder(actor, {
    recipient: "Sucursal",
    priority: "NORMAL",
  });
  if (!made.ok) throw new Error(JSON.stringify(made));
  const line = await setOutboundLine(actor, made.orderId, {
    productId,
    quantity,
  });
  if (!line.ok) throw new Error(JSON.stringify(line));
  return made.orderId;
}

async function setTo(actor: InventoryActor, key: string, value: string) {
  const set = await updateOperationSetting(
    actor,
    operationSettings,
    key,
    value,
  );
  if (!set.ok) throw new Error(set.error);
}

/** An order released with whatever there is (cross-docking waits for it). */
async function waiting(
  actor: InventoryActor,
  productId: string,
  quantity: string,
) {
  const order = await draftOrder(actor, productId, quantity);
  const released = await releaseOutboundOrder(actor, order, {
    takeWhatThereIs: true,
  });
  if (!released.ok) throw new Error(JSON.stringify(released));
  return order;
}

/** Runs everything at once; returns the raw errors (deadlocks among them). */
async function together(work: Array<() => Promise<unknown>>) {
  const settled = await Promise.allSettled(work.map((run) => run()));
  return settled
    .filter((one): one is PromiseRejectedResult => one.status === "rejected")
    .map((one) => String((one.reason as Error)?.message ?? one.reason));
}

let actor: InventoryActor;

beforeAll(async () => {
  actor = await company();
}, 60_000);

afterAll(() => db.$disconnect());

describe("locks in one order (WMS-76)", () => {
  it("relocating never deadlocks with an exit, a status change or releasing an order on the same shelf", async () => {
    // Different products on the same two shelves: the product locks do not
    // put them in line, only the shelves do.
    const moving = await product(actor);
    const back = await product(actor);
    const leaving = await product(actor);
    const damaged = await product(actor);
    const ordered = await product(actor);
    const a = await shelf(actor);
    const b = await shelf(actor);
    for (const item of [moving, back, leaving, damaged, ordered]) {
      await enter(actor, item, a, "500");
      await enter(actor, item, b, "500");
    }
    const errors: string[] = [];
    for (let round = 0; round < 10; round++) {
      const order = await draftOrder(actor, ordered);
      errors.push(
        ...(await together([
          () =>
            registerTransfer(actor, {
              productId: moving,
              locationId: a,
              toLocationId: b,
              quantity: "1",
              acceptCapacity: true,
            }),
          () =>
            registerTransfer(actor, {
              productId: back,
              locationId: b,
              toLocationId: a,
              quantity: "1",
              acceptCapacity: true,
            }),
          () =>
            registerExit(actor, {
              productId: leaving,
              locationId: a,
              quantity: "1",
            }),
          () =>
            changeStockStatus(actor, {
              productId: damaged,
              locationId: b,
              from: "AVAILABLE",
              to: "DAMAGED",
              quantity: "1",
              reason: "Golpe",
              idempotencyKey: newId(),
            }),
          () => releaseOutboundOrder(actor, order),
        ])),
      );
    }
    expect(errors).toEqual([]);
    expect(await reconcileStock(actor.organizationId)).toEqual([]);
  }, 180_000);

  it("a quick exit of many products never deadlocks with relocations of those products", async () => {
    const items = await Promise.all(
      Array.from({ length: 6 }, () => product(actor)),
    );
    const a = await shelf(actor);
    const b = await shelf(actor);
    for (const item of items) {
      await enter(actor, item, a, "100");
      await enter(actor, item, b, "100");
    }
    const errors: string[] = [];
    for (let round = 0; round < 6; round++) {
      errors.push(
        ...(await together([
          () =>
            registerQuickExit(actor, {
              lines: items.flatMap((productId) => [
                { productId, locationId: a, quantity: "1" },
                { productId, locationId: b, quantity: "1" },
              ]),
              reason: "Venta",
              idempotencyKey: newId(),
            }),
          ...items.map(
            (productId, n) => () =>
              registerTransfer(actor, {
                productId,
                locationId: n % 2 ? a : b,
                toLocationId: n % 2 ? b : a,
                quantity: "1",
                acceptCapacity: true,
              }),
          ),
        ])),
      );
    }
    expect(errors).toEqual([]);
    expect(await reconcileStock(actor.organizationId)).toEqual([]);
  }, 180_000);

  it("delivering tasks at once, both ways between the same shelves, never deadlocks", async () => {
    const items = await Promise.all(
      Array.from({ length: 4 }, () => product(actor)),
    );
    const a = await shelf(actor);
    const b = await shelf(actor);
    for (const item of items) {
      await enter(actor, item, a, "100");
      await enter(actor, item, b, "100");
    }
    const errors: string[] = [];
    for (let round = 0; round < 6; round++) {
      const tasks: string[] = [];
      for (const [n, item] of items.entries()) {
        const made = await createTask(actor, {
          productId: item,
          fromLocationId: n % 2 ? a : b,
          toLocationId: n % 2 ? b : a,
          quantity: "1",
          priority: "NORMAL",
          acceptCapacity: true,
        });
        if (!made.ok) throw new Error(JSON.stringify(made));
        for (const step of [acceptTask, pickUpTask]) {
          const done = await step(actor, made.taskId);
          if (!done.ok) throw new Error(JSON.stringify(done));
        }
        tasks.push(made.taskId);
      }
      errors.push(
        ...(await together([
          ...tasks.map((taskId) => () => deliverTask(actor, taskId)),
          () =>
            registerQuickExit(actor, {
              lines: items.map((productId, n) => ({
                productId,
                locationId: n % 2 ? b : a,
                quantity: "1",
              })),
              reason: "Venta",
              idempotencyKey: newId(),
            }),
        ])),
      );
    }
    expect(errors).toEqual([]);
    expect(await reconcileStock(actor.organizationId)).toEqual([]);
  }, 180_000);

  it("the first order of a new warehouse never deadlocks with changes to warehouses and locations", async () => {
    const owner = await company();
    const errors: string[] = [];
    for (let round = 0; round < 6; round++) {
      const made = await createFacility(owner, {
        name: `Almacén ${++counter}`,
        code: `A${counter}`,
      });
      if (!made.ok) throw new Error(JSON.stringify(made));
      const moved = await switchFacility(owner, made.facilityId);
      if (!moved.ok) throw new Error(JSON.stringify(moved));
      const item = await product(owner);
      const place = await shelf(owner);
      await enter(owner, item, place, "20");
      const first = await draftOrder(owner, item);
      const second = await draftOrder(owner, item);
      const spare = await createFacility(owner, {
        name: `Vacío ${++counter}`,
        code: `V${counter}`,
      });
      if (!spare.ok) throw new Error(JSON.stringify(spare));
      errors.push(
        ...(await together([
          () => releaseOutboundOrder(owner, first),
          () => releaseOutboundOrder(owner, second),
          () => editLocation(owner, place, { name: `Estante ${++counter}` }),
          () => createLocation(owner, { level: 1, name: `Zona ${++counter}` }),
          () =>
            createFacility(owner, {
              name: `Otro ${++counter}`,
              code: `O${counter}`,
            }),
          () => archiveFacility(owner, spare.facilityId),
        ])),
      );
    }
    expect(errors).toEqual([]);
    expect(await reconcileStock(owner.organizationId)).toEqual([]);
  }, 180_000);

  it("changing the active warehouse never deadlocks with creating or archiving one", async () => {
    const owner = await company();
    const errors: string[] = [];
    for (let round = 0; round < 10; round++) {
      const target = await createFacility(owner, {
        name: `Destino ${++counter}`,
        code: `D${counter}`,
      });
      const spare = await createFacility(owner, {
        name: `Sobra ${++counter}`,
        code: `S${counter}`,
      });
      if (!target.ok || !spare.ok) throw new Error("facility setup failed");
      errors.push(
        ...(await together([
          () => switchFacility(owner, target.facilityId),
          () => archiveFacility(owner, spare.facilityId),
          () =>
            createFacility(owner, {
              name: `Nuevo ${++counter}`,
              code: `N${counter}`,
            }),
          () => switchFacility(owner, spare.facilityId),
        ])),
      );
    }
    expect(errors).toEqual([]);
  }, 180_000);
  it("reactivating a warehouse never deadlocks with switching, creating, archiving or the location tree (WMS-85)", async () => {
    // Reactivating takes every warehouse (the one door) and then its
    // locations without waiting, as archiving does: nothing may close a
    // circle with it, and an entry into one of its shelves either waits it
    // out or is refused.
    const owner = await company();
    const item = await product(owner);
    const errors: string[] = [];
    for (let round = 0; round < 10; round++) {
      const target = await createFacility(owner, {
        name: `Vuelve ${++counter}`,
        code: `V${counter}`,
      });
      const spare = await createFacility(owner, {
        name: `Sobra ${++counter}`,
        code: `S${counter}`,
      });
      if (!target.ok || !spare.ok) throw new Error("facility setup failed");
      const moved = await switchFacility(owner, target.facilityId);
      if (!moved.ok) throw new Error("switch failed");
      const inTarget = await shelf(owner);
      const main = await db.facility.findFirstOrThrow({
        where: { organizationId: owner.organizationId, isDefault: true },
        select: { id: true },
      });
      await switchFacility(owner, main.id);
      const inMain = await shelf(owner);
      const archived = await archiveFacility(owner, target.facilityId);
      if (!archived.ok) throw new Error(JSON.stringify(archived));
      errors.push(
        ...(await together([
          () => reactivateFacility(owner, target.facilityId),
          () => archiveFacility(owner, spare.facilityId),
          () =>
            createFacility(owner, {
              name: `Nuevo ${++counter}`,
              code: `N${counter}`,
            }),
          () => switchFacility(owner, target.facilityId),
          () =>
            registerEntry(owner, {
              productId: item,
              locationId: inTarget,
              quantity: "1",
              acceptRepeat: true,
              acceptCapacity: true,
            }),
          () =>
            registerEntry(owner, {
              productId: item,
              locationId: inMain,
              quantity: "1",
              acceptRepeat: true,
              acceptCapacity: true,
            }),
          () => editLocation(owner, inMain, { name: `Editado ${++counter}` }),
        ])),
      );
      const stockedArchived = await db.stockBalance.count({
        where: {
          organizationId: owner.organizationId,
          quantity: { gt: 0 },
          location: { archivedAt: { not: null } },
        },
      });
      expect(stockedArchived).toBe(0);
    }
    expect(errors).toEqual([]);
    expect(await reconcileStock(owner.organizationId)).toEqual([]);
  }, 300_000);
  it("archiving a warehouse never deadlocks with an entry that then locks the shelf of its putaway task (WMS-82)", async () => {
    // The entry locks «General» of the warehouse and, at the end, the shelf
    // its putaway task recommends: two locations one after the other.
    // Archiving takes every location of the warehouse without waiting, so
    // it answers «try again» instead of closing a circle.
    const owner = await company();
    const set = await updateOperationSetting(
      owner,
      operationSettings,
      "inventory.putaway.mode",
      "tasks",
    );
    if (!set.ok) throw new Error(set.error);
    const item = await product(owner);
    const errors: string[] = [];
    for (let round = 0; round < 20; round++) {
      const made = await createFacility(owner, {
        name: `Por archivar ${++counter}`,
        code: `P${counter}`,
      });
      if (!made.ok) throw new Error("facility setup failed");
      const moved = await switchFacility(owner, made.facilityId);
      if (!moved.ok) throw new Error("switch failed");
      for (let n = 0; n < 3; n++) await shelf(owner);
      errors.push(
        ...(await together([
          () =>
            registerEntry(owner, {
              productId: item,
              quantity: "4",
              acceptRepeat: true,
              acceptCapacity: true,
            }),
          () => archiveFacility(owner, made.facilityId),
        ])),
      );
      const archived = await db.facility.findUniqueOrThrow({
        where: { id: made.facilityId },
        select: { archivedAt: true },
      });
      const stocked = await db.stockBalance.count({
        where: {
          organizationId: owner.organizationId,
          quantity: { gt: 0 },
          location: { facilityId: made.facilityId },
        },
      });
      expect(archived.archivedAt !== null && stocked > 0).toBe(false);
    }
    expect(errors).toEqual([]);
    expect(await reconcileStock(owner.organizationId)).toEqual([]);
  }, 180_000);
  it("delivering a put-away to a shelf never deadlocks with an entry to the same dock (WMS-82 review, C1)", async () => {
    // Shelf E created before dock M (E < M). The put-away M→E locks
    // [E, M]; an entry of another product to M locks M and creates its
    // put-away towards E. No hidden lock on E may come after M.
    const owner = await company();
    await setTo(owner, "inventory.putaway.mode", "tasks");
    const shelfCode = `E${++counter}`;
    const shelfE = await createLocation(owner, {
      level: 3,
      name: `Estante E ${counter}`,
      code: shelfCode,
    });
    const dock = await createLocation(owner, {
      level: 1,
      name: `Muelle ${++counter}`,
      type: "RECEIVING",
    });
    if (!shelfE.ok || !dock.ok) throw new Error("location setup failed");
    const errors: string[] = [];
    for (let round = 0; round < 20; round++) {
      const first = await product(owner);
      const second = await product(owner);
      await enter(owner, first, dock.locationId, "3");
      const task = await db.warehouseTask.findFirstOrThrow({
        where: {
          organizationId: owner.organizationId,
          productId: first,
          kind: "PUTAWAY",
        },
        select: { id: true },
      });
      expect(await acceptTask(owner, task.id)).toMatchObject({ ok: true });
      expect(await pickUpTask(owner, task.id)).toMatchObject({ ok: true });
      errors.push(
        ...(await together([
          () =>
            deliverTask(owner, task.id, {
              locationCode: shelfCode,
              acceptCapacity: true,
            }),
          () => enter(owner, second, dock.locationId, "2"),
        ])),
      );
    }
    expect(errors).toEqual([]);
    expect(await reconcileStock(owner.organizationId)).toEqual([]);
  }, 180_000);

  it("delivering a cross-dock pick never deadlocks with an entry to the same dock that serves another order (WMS-82 review, C1)", async () => {
    const owner = await company();
    await setTo(owner, "inventory.putaway.mode", "tasks");
    await setTo(owner, "inventory.crossdock.mode", "on");
    await shelf(owner);
    // «Preparación» first (the first release creates it), the dock after.
    const warmUp = await product(owner);
    await waiting(owner, warmUp, "1");
    const dock = await createLocation(owner, {
      level: 1,
      name: `Muelle ${++counter}`,
      type: "RECEIVING",
    });
    if (!dock.ok) throw new Error("location setup failed");
    const dockName = (
      await db.location.findUniqueOrThrow({ where: { id: dock.locationId } })
    ).name;
    const errors: string[] = [];
    for (let round = 0; round < 20; round++) {
      const first = await product(owner);
      const second = await product(owner);
      await waiting(owner, first, "2");
      await waiting(owner, second, "2");
      await enter(owner, first, dock.locationId, "2");
      const task = await db.warehouseTask.findFirstOrThrow({
        where: {
          organizationId: owner.organizationId,
          productId: first,
          kind: "PICK",
        },
        select: { id: true },
      });
      const sku = (await db.product.findUniqueOrThrow({ where: { id: first } }))
        .sku;
      expect(await acceptTask(owner, task.id)).toMatchObject({ ok: true });
      expect(
        await confirmPick(owner, task.id, {
          productCode: sku,
          locationCode: dockName,
          quantity: "2",
        }),
      ).toMatchObject({ ok: true });
      errors.push(
        ...(await together([
          () => deliverTask(owner, task.id),
          () => enter(owner, second, dock.locationId, "2"),
        ])),
      );
    }
    expect(errors).toEqual([]);
    expect(await reconcileStock(owner.organizationId)).toEqual([]);
  }, 240_000);

  it("the first release of a new warehouse never deadlocks with a customer return on the same shelf (WMS-82 review, A1)", async () => {
    const owner = await company();
    const errors: string[] = [];
    for (let round = 0; round < 20; round++) {
      const made = await createFacility(owner, {
        name: `Nuevo surtido ${++counter}`,
        code: `R${counter}`,
      });
      if (!made.ok) throw new Error("facility setup failed");
      const moved = await switchFacility(owner, made.facilityId);
      if (!moved.ok) throw new Error("switch failed");
      const place = await shelf(owner);
      const ordered = await product(owner);
      const returned = await product(owner);
      await enter(owner, ordered, place, "5");
      const order = await draftOrder(owner, ordered, "2");
      errors.push(
        ...(await together([
          () => releaseOutboundOrder(owner, order),
          () =>
            receiveCustomerReturn(owner, {
              returnedBy: "Cliente",
              reason: "No era lo que pidió",
              locationId: place,
              idempotencyKey: newId(),
              lines: [{ productId: returned, quantity: "1" }],
            }),
        ])),
      );
    }
    expect(errors).toEqual([]);
    expect(await reconcileStock(owner.organizationId)).toEqual([]);
  }, 240_000);
  it("archiving a warehouse never deadlocks with a team change of someone who works there (WMS-82)", async () => {
    // Archiving updates the memberships that work in the warehouse and
    // writes its audit line (which points to the company); a team change
    // locks the company and then the membership.
    const owner = await company();
    const memberId = await newUser();
    const membership = await db.membership.create({
      data: {
        id: newId(),
        organizationId: owner.organizationId,
        userId: memberId,
        status: "ACTIVE",
      },
    });
    await db.membershipRole.create({
      data: {
        id: newId(),
        organizationId: owner.organizationId,
        membershipId: membership.id,
        role: "operator",
      },
    });
    const main = await db.facility.findFirstOrThrow({
      where: { organizationId: owner.organizationId, isDefault: true },
      select: { id: true },
    });
    const errors: string[] = [];
    for (let round = 0; round < 20; round++) {
      const made = await createFacility(owner, {
        name: `Con gente ${++counter}`,
        code: `G${counter}`,
      });
      if (!made.ok) throw new Error("facility setup failed");
      await db.membership.update({
        where: { id: membership.id },
        data: { activeFacilityId: made.facilityId },
      });
      errors.push(
        ...(await together([
          () => archiveFacility(owner, made.facilityId),
          () =>
            setMemberScope(owner.organizationId, owner.userId, {
              userId: memberId,
              facilities: round % 2 === 0 ? [{ facilityId: main.id }] : [],
            }),
        ])),
      );
    }
    expect(errors).toEqual([]);
  }, 180_000);

  it("reporting production never deadlocks with exits, moves, releases, scrap, reversals and changes of the area (WMS-29)", async () => {
    const { owner, area, shelf, crate, board, screw } =
      await production.workshop();
    await production.setting(owner, "production.report.photo", "optional");
    const other = await production.product(owner, "Otro");
    const moved = await production.product(owner, "Movido");
    await production.enter(owner, other, shelf, "500");
    await production.enter(owner, moved, shelf, "500");
    await production.enter(owner, board, shelf, "900");
    await production.enter(owner, screw, shelf, "900");
    const errors: string[] = [];
    let previous: string | null = null;
    for (let round = 0; round < 6; round++) {
      const first = await production.order(owner, crate, area, "4");
      const second = await production.order(owner, crate, area, "2");
      const released = await releaseProductionOrder(owner, first);
      if (!released.ok) throw new Error(JSON.stringify(released));
      const line = (await production.linesOf(first))[0]!;
      const toReverse: string | null = previous;
      const results: PromiseSettledResult<unknown>[] = await Promise.allSettled(
        [
          reportProduction(owner, first, {
            good: "2",
            idempotencyKey: newId(),
          }),
          registerExit(owner, {
            productId: other,
            locationId: shelf,
            quantity: "1",
          }),
          registerTransfer(owner, {
            productId: moved,
            locationId: shelf,
            toLocationId: area,
            quantity: "1",
            acceptCapacity: true,
          }),
          editLocation(owner, area, { name: `Línea ${++counter}` }),
          releaseProductionOrder(owner, second),
          reportMaterialScrap(owner, first, {
            orderLineId: line.id,
            quantity: "1",
            reason: "Se rompió",
            idempotencyKey: newId(),
          }),
          toReverse
            ? reverseProductionReport(owner, toReverse, "Prueba de candados")
            : Promise.resolve(null),
        ],
      );
      for (const result of results) {
        if (result.status === "rejected") {
          errors.push(
            String((result.reason as Error)?.message ?? result.reason),
          );
        }
      }
      const reported = results[0] as PromiseSettledResult<
        Awaited<ReturnType<typeof reportProduction>>
      >;
      previous =
        reported.status === "fulfilled" && reported.value.ok
          ? reported.value.reportId
          : null;
    }
    expect(errors).toEqual([]);
    expect(await reconcileStock(owner.organizationId)).toEqual([]);
  }, 240_000);

  it("reporting production never deadlocks with «Surtir a producción» deliveries, exits from the area or archiving a shelf (WMS-29)", async () => {
    const { owner, area, shelf, crate, board, screw } =
      await production.workshop();
    await production.setting(owner, "production.report.photo", "optional");
    await production.setting(owner, "production.materials.mode", "issue");
    const other = await production.product(owner, "En la línea");
    await production.enter(owner, other, area, "500");
    await production.enter(owner, board, shelf, "900");
    await production.enter(owner, screw, shelf, "900");
    const errors: string[] = [];
    for (let round = 0; round < 5; round++) {
      const id = await production.order(owner, crate, area, "2");
      const released = await releaseProductionOrder(owner, id);
      if (!released.ok) throw new Error(JSON.stringify(released));
      const tasks = await db.warehouseTask.findMany({
        where: { kind: "ISSUE", productionOrderLine: { orderId: id } },
        orderBy: { id: "asc" },
      });
      // One delivered first, the other at the same time as the report.
      for (const task of tasks) {
        await acceptTask(owner, task.id);
        await pickUpTask(owner, task.id);
      }
      await deliverTask(owner, tasks[0]!.id);
      const empty = await production.place(owner, "Vacío");
      const results = await Promise.allSettled([
        deliverTask(owner, tasks[1]!.id),
        reportProduction(owner, id, { good: "1", idempotencyKey: newId() }),
        registerExit(owner, {
          productId: other,
          locationId: area,
          quantity: "1",
        }),
        archiveLocation(owner, empty),
        editLocation(owner, area, { name: `Línea ${++counter}` }),
      ]);
      for (const result of results) {
        if (result.status === "rejected") {
          errors.push(
            String((result.reason as Error)?.message ?? result.reason),
          );
        }
      }
    }
    expect(errors).toEqual([]);
    expect(await reconcileStock(owner.organizationId)).toEqual([]);
  }, 240_000);

  it("scrap of one material never deadlocks with delivering another material of the same order to the line (WMS-29)", async () => {
    const { owner, area, shelf, crate, board, screw } =
      await production.workshop();
    await production.setting(owner, "production.materials.mode", "issue");
    await production.enter(owner, board, shelf, "1000");
    await production.enter(owner, screw, shelf, "1000");
    const errors: string[] = [];
    for (let round = 0; round < 12; round++) {
      const id = await production.order(owner, crate, area, "2");
      const released = await releaseProductionOrder(owner, id);
      if (!released.ok) throw new Error(JSON.stringify(released));
      const tasks = await db.warehouseTask.findMany({
        where: { kind: "ISSUE", productionOrderLine: { orderId: id } },
        orderBy: { id: "asc" },
      });
      for (const task of tasks) {
        await acceptTask(owner, task.id);
        await pickUpTask(owner, task.id);
      }
      const boards = tasks.find((task) => task.productId === board)!;
      const screws = tasks.find((task) => task.productId === screw)!;
      await deliverTask(owner, boards.id);
      const line = (await production.linesOf(id)).find(
        (each) => each.productId === board,
      )!;
      const results = await Promise.allSettled([
        reportMaterialScrap(owner, id, {
          orderLineId: line.id,
          quantity: "1",
          reason: "Se rompió",
          idempotencyKey: newId(),
        }),
        deliverTask(owner, screws.id),
      ]);
      for (const result of results) {
        if (result.status === "rejected") {
          errors.push(
            String((result.reason as Error)?.message ?? result.reason),
          );
        }
      }
    }
    expect(errors).toEqual([]);
    expect(await reconcileStock(owner.organizationId)).toEqual([]);
  }, 240_000);

  it("reversing a report never deadlocks with delivering a material it consumed none of (WMS-29)", async () => {
    const { owner, area, shelf, board } = await production.workshop();
    await production.setting(owner, "production.report.photo", "optional");
    await production.setting(owner, "production.materials.mode", "issue");
    const box = await production.product(owner, "Caja");
    const washer = await production.product(owner, "Arandela");
    // Half a washer per box: the second box consumes none (rounded up once).
    await production.recipe(
      owner,
      box,
      [
        [board, "8"],
        [washer, "1"],
      ],
      "2",
    );
    await production.enter(owner, board, shelf, "1000");
    await production.enter(owner, washer, shelf, "1000");
    const errors: string[] = [];
    for (let round = 0; round < 10; round++) {
      // Released with nothing in the area: a task per material. Then free
      // stock reaches the area and the reports take it.
      const id = await production.order(owner, box, area, "4");
      const released = await releaseProductionOrder(owner, id);
      if (!released.ok) throw new Error(JSON.stringify(released));
      await production.enter(owner, board, area, "8");
      await production.enter(owner, washer, area, "1");
      const first = await reportProduction(owner, id, {
        good: "1",
        idempotencyKey: newId(),
      });
      const second = await reportProduction(owner, id, {
        good: "1",
        idempotencyKey: newId(),
      });
      if (!first.ok || !second.ok) {
        throw new Error(JSON.stringify([first, second]));
      }
      const washers = await db.warehouseTask.findFirstOrThrow({
        where: {
          kind: "ISSUE",
          productId: washer,
          productionOrderLine: { orderId: id },
        },
      });
      await acceptTask(owner, washers.id);
      await pickUpTask(owner, washers.id);
      const results = await Promise.allSettled([
        reverseProductionReport(owner, second.reportId, "Prueba de candados"),
        deliverTask(owner, washers.id),
      ]);
      for (const result of results) {
        if (result.status === "rejected") {
          errors.push(
            String((result.reason as Error)?.message ?? result.reason),
          );
        }
      }
    }
    expect(errors).toEqual([]);
    expect(await reconcileStock(owner.organizationId)).toEqual([]);
  }, 240_000);

  it("blocking a lot by an automation never deadlocks with exits, releasing an order or moving the same lot, nor takes what was reserved (WMS-64)", async () => {
    const actor = await company();
    const made = await createProduct(actor, {
      sku: `CND-${++counter}`,
      name: `Producto ${counter}`,
      tracking: "LOT",
      lotExpiry: "OPTIONAL",
    });
    if (!made.ok) throw new Error(JSON.stringify(made));
    const productId = made.productId;
    const place = await shelf(actor);
    const other = await shelf(actor);
    const today = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Mexico_City",
    }).format(new Date());
    const soon = new Date(`${today}T00:00:00Z`);
    soon.setUTCDate(soon.getUTCDate() + 5);
    const rule = await createAutomationRule(
      actor,
      {
        name: "Bloquear lo que caduca",
        triggerKey: "inventory.lot.expiring",
        actions: [{ key: "inventory.stock.block", options: {} }],
      },
      automationCatalog,
    );
    if (!rule.ok) throw new Error(JSON.stringify(rule));
    const work = async () => {
      for (let ran = 0; ran < 50; ran++) {
        if ((await runNextJob(jobHandlers)).kind === "idle") break;
      }
    };
    const errors: string[] = [];
    const settle = (results: PromiseSettledResult<unknown>[]) => {
      for (const result of results) {
        if (result.status === "rejected") {
          errors.push(
            String((result.reason as Error)?.message ?? result.reason),
          );
        }
      }
    };
    for (let round = 0; round < 6; round++) {
      const code = `L${round}-${counter}`;
      const entry = await registerEntry(actor, {
        productId,
        locationId: place,
        quantity: "20",
        lotCode: code,
        lotExpiresOn: soon.toISOString().slice(0, 10),
        acceptRepeat: true,
      });
      if (!entry.ok) throw new Error(JSON.stringify(entry));
      const lotId = (
        await db.lot.findFirstOrThrow({ where: { productId, code } })
      ).id;
      // Against exits of the same lot, one after another (the lot that
      // expires first is the one surtido first).
      await runAutomationRound(actor.organizationId, automationCatalog);
      settle(
        await Promise.allSettled([
          work(),
          (async () => {
            for (let n = 0; n < 4; n++) {
              await registerExit(actor, {
                productId,
                locationId: place,
                lotId,
                quantity: "1",
              } as never);
            }
          })(),
        ]),
      );
      // Against moving the same lot and releasing an order.
      await registerEntry(actor, {
        productId,
        locationId: place,
        quantity: "12",
        lotCode: code,
        lotExpiresOn: soon.toISOString().slice(0, 10),
        acceptRepeat: true,
      });
      await runAutomationRound(actor.organizationId, automationCatalog);
      const order = await draftOrder(actor, productId, "5");
      settle(
        await Promise.allSettled([
          work(),
          releaseOutboundOrder(actor, order, { takeWhatThereIs: true }),
          registerTransfer(actor, {
            productId,
            locationId: place,
            toLocationId: other,
            lotId,
            quantity: "3",
            acceptCapacity: true,
          } as never),
        ]),
      );
      // Against a transfer task of the same lot, from creating it to
      // delivering it: what it carries is never blocked under it.
      await registerEntry(actor, {
        productId,
        locationId: place,
        quantity: "6",
        lotCode: code,
        lotExpiresOn: soon.toISOString().slice(0, 10),
        acceptRepeat: true,
      });
      await runAutomationRound(actor.organizationId, automationCatalog);
      settle(
        await Promise.allSettled([
          work(),
          (async () => {
            const made = await createTask(actor, {
              productId,
              lotId,
              fromLocationId: place,
              toLocationId: other,
              quantity: "2",
              priority: "NORMAL",
              acceptCapacity: true,
            } as never);
            // Blocked before the task was asked for: nothing to carry.
            if (!made.ok) return;
            for (const step of [acceptTask, pickUpTask]) {
              const done = await step(actor, made.taskId);
              if (!done.ok) throw new Error(JSON.stringify(done));
            }
            const delivered = await deliverTask(actor, made.taskId, {
              acceptCapacity: true,
            } as never);
            if (!delivered.ok) throw new Error(JSON.stringify(delivered));
          })(),
        ]),
      );
    }
    expect(errors).toEqual([]);
    // One more round: what is still free gets blocked, nothing reserved.
    await runAutomationRound(actor.organizationId, automationCatalog);
    await work();
    const balances = await db.stockBalance.findMany({
      where: { organizationId: actor.organizationId, productId },
    });
    const reservations = await db.stockReservation.findMany({
      where: {
        organizationId: actor.organizationId,
        productId,
        state: "ACTIVE",
      },
    });
    let blocked = 0;
    for (const lot of new Set(balances.map((row) => row.lotId))) {
      const available = balances
        .filter((row) => row.lotId === lot && row.status === "AVAILABLE")
        .reduce((sum, row) => sum + Number(row.quantity), 0);
      const reserved = reservations
        .filter((row) => row.lotId === lot)
        .reduce((sum, row) => sum + Number(row.remaining), 0);
      // Only what an order reserved stays available.
      expect(available).toBe(reserved);
      blocked += balances
        .filter((row) => row.lotId === lot && row.status === "BLOCKED")
        .reduce((sum, row) => sum + Number(row.quantity), 0);
    }
    expect(blocked).toBeGreaterThan(0);
    // No run of the rule failed: there is no «it moved meanwhile».
    expect(
      await db.automationRun.count({
        where: { ruleId: rule.id, status: "FAILED" },
      }),
    ).toBe(0);
    expect(await reconcileStock(actor.organizationId)).toEqual([]);
    expect(await reconcileValue(actor.organizationId)).toEqual([]);
    // Jobs this test queued never reach the queue of another file.
    await db.job.deleteMany({
      where: { organizationId: actor.organizationId },
    });
  }, 240_000);

  it("deciding a verification never deadlocks with reports, reversals, status changes, exits and changes of the area (WMS-30B)", async () => {
    const { owner, area, shelf, crate, board, screw } =
      await production.workshop([
        "inventory",
        "warehouse",
        "analytics",
        "production",
        "quality",
      ]);
    await production.setting(owner, "production.report.photo", "optional");
    const other = await production.product(owner, "Otro en la línea");
    await production.enter(owner, other, area, "500");
    await production.enter(owner, board, shelf, "2000");
    await production.enter(owner, screw, shelf, "2000");
    const quarantine = await production.place(owner, "Cuarentena", {
      type: "QUARANTINE",
    });
    const errors: string[] = [];
    const id = await production.order(owner, crate, area, "200");
    const released = await releaseProductionOrder(owner, id);
    if (!released.ok) throw new Error(JSON.stringify(released));
    const reportLine = async (reportId: string) =>
      (
        await db.productionReportLine.findFirstOrThrow({
          where: { reportId, kind: "OUTPUT" },
        })
      ).id;
    let spare: string | null = null;
    for (let round = 0; round < 6; round++) {
      const lot = await reportProduction(owner, id, {
        good: "4",
        idempotencyKey: newId(),
      });
      if (!lot.ok) throw new Error(JSON.stringify(lot));
      const started = await startInspection(owner, {
        productId: crate,
        locationId: area,
        origin: "PRODUCTION",
        lineId: await reportLine(lot.reportId),
        idempotencyKey: newId(),
      });
      if (!started.ok) throw new Error(JSON.stringify(started));
      const toReverse: string | null = spare;
      const results: PromiseSettledResult<unknown>[] = await Promise.allSettled(
        [
          decideInspection(owner, {
            inspectionId: started.inspectionId,
            idempotencyKey: newId(),
            outcomes: [
              { status: "AVAILABLE", quantity: "2", toLocationId: shelf },
              {
                status: "QUARANTINE",
                quantity: "1",
                reason: "Revisar",
                toLocationId: quarantine,
              },
              { status: "REJECTED", quantity: "1", reason: "No cumple" },
            ],
          }),
          reportProduction(owner, id, { good: "1", idempotencyKey: newId() }),
          toReverse
            ? reverseProductionReport(owner, toReverse, "Prueba de candados")
            : Promise.resolve(null),
          changeStockStatus(owner, {
            productId: other,
            locationId: area,
            from: "AVAILABLE",
            to: "DAMAGED",
            quantity: "1",
            reason: "Golpe",
            idempotencyKey: newId(),
          }),
          registerExit(owner, {
            productId: other,
            locationId: area,
            quantity: "1",
          }),
          registerTransfer(owner, {
            productId: board,
            locationId: shelf,
            toLocationId: quarantine,
            quantity: "1",
            acceptCapacity: true,
          }),
          editLocation(owner, area, { name: `Línea ${++counter}` }),
        ],
      );
      for (const result of results) {
        if (result.status === "rejected") {
          errors.push(
            String((result.reason as Error)?.message ?? result.reason),
          );
        }
      }
      const reported = results[1] as PromiseSettledResult<
        Awaited<ReturnType<typeof reportProduction>>
      >;
      spare =
        reported.status === "fulfilled" && reported.value.ok
          ? reported.value.reportId
          : null;
    }
    expect(errors).toEqual([]);
    expect(await reconcileStock(owner.organizationId)).toEqual([]);
    void cancelInspection;
  }, 240_000);

  it("deciding a verification never deadlocks with the reversal of its report, a new report, scrap, status changes and disposals of the same slot, nor with a second inspector (WMS-30B)", async () => {
    const { owner, area, shelf, crate, board, screw } =
      await production.workshop([
        "inventory",
        "warehouse",
        "analytics",
        "production",
        "quality",
      ]);
    await production.setting(owner, "production.report.photo", "optional");
    await production.enter(owner, board, shelf, "3000");
    await production.enter(owner, screw, shelf, "3000");
    const inspectorA = await production.member(owner.organizationId, [
      "quality_inspector",
    ]);
    const inspectorB = await production.member(owner.organizationId, [
      "quality_inspector",
    ]);
    const id = await production.order(owner, crate, area, "400");
    const released = await releaseProductionOrder(owner, id);
    if (!released.ok) throw new Error(JSON.stringify(released));
    const material = (await production.linesOf(id))[0]!;
    const errors: string[] = [];
    for (let round = 0; round < 6; round++) {
      // A lot to verify, another left loose in the same slot (part of it
      // damaged), and a third lot whose report is reversed meanwhile.
      const lot = await reportProduction(owner, id, {
        good: "4",
        idempotencyKey: newId(),
      });
      const loose = await reportProduction(owner, id, {
        good: "3",
        idempotencyKey: newId(),
      });
      if (!lot.ok || !loose.ok) throw new Error(JSON.stringify([lot, loose]));
      const damaged = await changeStockStatus(owner, {
        productId: crate,
        locationId: area,
        from: "INSPECTION",
        to: "DAMAGED",
        quantity: "1",
        reason: "Golpe",
        idempotencyKey: newId(),
      });
      if (!damaged.ok) throw new Error(JSON.stringify(damaged));
      const output = await db.productionReportLine.findFirstOrThrow({
        where: { reportId: lot.reportId, kind: "OUTPUT" },
      });
      const started = await startInspection(inspectorA, {
        productId: crate,
        locationId: area,
        origin: "PRODUCTION",
        lineId: output.id,
        idempotencyKey: newId(),
      });
      if (!started.ok) throw new Error(JSON.stringify(started));
      const decide = (actor: typeof owner) =>
        decideInspection(actor, {
          inspectionId: started.inspectionId,
          idempotencyKey: newId(),
          outcomes: [
            { status: "AVAILABLE", quantity: "3", toLocationId: shelf },
            { status: "REJECTED", quantity: "1", reason: "No cumple" },
          ],
        });
      const results = await Promise.allSettled([
        decide(inspectorA),
        decide(inspectorB),
        reverseProductionReport(owner, lot.reportId, "Prueba de candados"),
        reportProduction(owner, id, { good: "1", idempotencyKey: newId() }),
        reportMaterialScrap(owner, id, {
          orderLineId: material.id,
          quantity: "1",
          reason: "Se rompió",
          idempotencyKey: newId(),
        }),
        changeStockStatus(owner, {
          productId: crate,
          locationId: area,
          from: "INSPECTION",
          to: "REJECTED",
          quantity: "1",
          reason: "No cumple",
          idempotencyKey: newId(),
        }),
        disposeStock(owner, {
          productId: crate,
          locationId: area,
          status: "DAMAGED",
          quantity: "1",
          reason: "Se tira",
          idempotencyKey: newId(),
        }),
      ]);
      for (const result of results) {
        if (result.status === "rejected") {
          errors.push(
            String((result.reason as Error)?.message ?? result.reason),
          );
        }
      }
      // Exactly one inspector decides; the reversal never takes what is held.
      const decided = results
        .slice(0, 2)
        .filter(
          (each) =>
            each.status === "fulfilled" && (each.value as { ok: boolean }).ok,
        ).length;
      if (decided !== 1) errors.push(`round ${round}: ${decided} decisions`);
      const reversed = results[2];
      if (
        reversed?.status === "fulfilled" &&
        (reversed.value as { ok: boolean }).ok
      ) {
        errors.push(`round ${round}: a held lot was reversed`);
      }
    }
    expect(errors).toEqual([]);
    expect(await reconcileStock(owner.organizationId)).toEqual([]);
    void cancelInspection;
  }, 240_000);

  it("two verifications with destinations in different branches with capacity never deadlock (WMS-30B, M1)", async () => {
    // The reviewer's case: the capacity of the destinations and their
    // ancestors is taken in one batch per transaction (one
    // `checkPlacement` with every arrival); destination by destination,
    // A took Z1 then Z2 and B took Z2 then Z1.
    const { owner } = await production.workshop([
      "inventory",
      "warehouse",
      "analytics",
      "production",
      "quality",
    ]);
    const z1 = await production.place(owner, "Z1");
    const z2 = await production.place(owner, "Z2");
    for (const zone of [z2, z1]) {
      const limited = await setLocationLimits(owner, zone, {
        maxUnits: "100000",
      });
      if (!limited.ok) throw new Error(JSON.stringify(limited));
    }
    const s1 = await production.place(owner, "S1", { parentId: z1, level: 2 });
    const s2 = await production.place(owner, "S2", { parentId: z2, level: 2 });
    const s4 = await production.place(owner, "S4", { parentId: z2, level: 2 });
    const s3 = await production.place(owner, "S3", { parentId: z1, level: 2 });
    const rounds = 15;
    const lots: { productId: string; dock: string }[] = [];
    for (const name of ["Uno", "Dos"]) {
      const productId = await production.product(owner, name);
      const dock = await production.place(owner, `Muelle ${name}`, {
        type: "RECEIVING",
      });
      await production.enter(owner, productId, dock, String(rounds * 4));
      const moved = await changeStockStatus(owner, {
        productId,
        locationId: dock,
        from: "AVAILABLE",
        to: "INSPECTION",
        quantity: String(rounds * 4),
        reason: "Revisar",
        idempotencyKey: newId(),
      });
      if (!moved.ok) throw new Error(JSON.stringify(moved));
      lots.push({ productId, dock });
    }
    const errors: string[] = [];
    for (let round = 0; round < rounds; round++) {
      const started = [];
      for (const lot of lots) {
        const one = await startInspection(owner, {
          productId: lot.productId,
          locationId: lot.dock,
          origin: "OTHER",
          quantity: "4",
          idempotencyKey: newId(),
        });
        if (!one.ok) throw new Error(JSON.stringify(one));
        started.push(one.inspectionId);
      }
      const decide = (inspectionId: string, good: string, bad: string) =>
        decideInspection(owner, {
          inspectionId,
          idempotencyKey: newId(),
          outcomes: [
            { status: "AVAILABLE", quantity: "3", toLocationId: good },
            {
              status: "REJECTED",
              quantity: "1",
              reason: "No cumple",
              toLocationId: bad,
            },
          ],
        });
      const results = await Promise.allSettled([
        decide(started[0]!, s1, s2),
        decide(started[1]!, s3, s4),
      ]);
      for (const result of results) {
        if (result.status === "rejected") {
          errors.push(
            String((result.reason as Error)?.message ?? result.reason),
          );
        } else if (!result.value.ok) {
          errors.push(`round ${round}: ${JSON.stringify(result.value)}`);
        }
      }
    }
    expect(errors).toEqual([]);
    expect(await reconcileStock(owner.organizationId)).toEqual([]);
  }, 240_000);
  it("closing an order never deadlocks with a report, a reversal, scrap, an ISSUE delivery, a verification of its lot, the put-away of its lot nor a second close (WMS-31)", async () => {
    const { owner, area, shelf, crate, board, screw } =
      await production.workshop([
        "inventory",
        "warehouse",
        "analytics",
        "production",
        "quality",
      ]);
    await production.setting(owner, "production.report.photo", "optional");
    await production.setting(owner, "production.materials.mode", "issue");
    await production.setting(owner, "inventory.putaway.mode", "tasks");
    await production.enter(owner, board, shelf, "3000");
    await production.enter(owner, screw, shelf, "3000");
    const inspector = await production.member(owner.organizationId, [
      "quality_inspector",
    ]);
    const shelfRow = await db.location.findFirstOrThrow({
      where: { id: shelf },
    });
    const errors: string[] = [];
    for (let round = 0; round < 6; round++) {
      const id = await production.order(owner, crate, area, "20");
      const released = await releaseProductionOrder(owner, id);
      if (!released.ok) throw new Error(JSON.stringify(released));
      const issue = await db.warehouseTask.findMany({
        where: { kind: "ISSUE", productionOrderLine: { orderId: id } },
        orderBy: { id: "asc" },
      });
      const boardTask = issue.find((task) => task.productId === board)!;
      await acceptTask(owner, boardTask.id);
      await pickUpTask(owner, boardTask.id);
      // Free material in the area for the reports.
      await production.enter(owner, board, area, "40");
      await production.enter(owner, screw, area, "50");
      const lots = [];
      for (let n = 0; n < 3; n++) {
        const done = await reportProduction(owner, id, {
          good: "2",
          idempotencyKey: newId(),
        });
        if (!done.ok) throw new Error(JSON.stringify(done));
        lots.push(
          await db.productionReportLine.findFirstOrThrow({
            where: { reportId: done.reportId, kind: "OUTPUT" },
          }),
        );
      }
      const start = async (lineId: string) => {
        const started = await startInspection(inspector, {
          productId: crate,
          locationId: area,
          origin: "PRODUCTION",
          lineId,
          idempotencyKey: newId(),
        });
        if (!started.ok) throw new Error(JSON.stringify(started));
        return started.inspectionId;
      };
      // Lot 0 already approved, with its put-away picked up.
      const first = await start(lots[0]!.id);
      const approved = await decideInspection(inspector, {
        inspectionId: first,
        idempotencyKey: newId(),
        outcomes: [{ status: "AVAILABLE", quantity: "2" }],
      });
      if (!approved.ok) throw new Error(JSON.stringify(approved));
      const putaway = await db.warehouseTask.findFirstOrThrow({
        where: { productionReportId: lots[0]!.reportId },
      });
      await acceptTask(owner, putaway.id);
      await pickUpTask(owner, putaway.id);
      const second = await start(lots[1]!.id);
      const material = (await production.linesOf(id))[1]!;
      const results = await Promise.allSettled([
        closeProductionOrder(owner, id, "Prueba de candados"),
        closeProductionOrder(owner, id, "Prueba de candados"),
        reportProduction(owner, id, { good: "1", idempotencyKey: newId() }),
        reverseProductionReport(owner, lots[2]!.reportId, "Prueba"),
        reportMaterialScrap(owner, id, {
          orderLineId: material.id,
          quantity: "1",
          reason: "Se rompió",
          idempotencyKey: newId(),
        }),
        deliverTask(owner, boardTask.id),
        decideInspection(inspector, {
          inspectionId: second,
          idempotencyKey: newId(),
          outcomes: [{ status: "AVAILABLE", quantity: "2" }],
        }),
        deliverTask(owner, putaway.id, { locationCode: shelfRow.name }),
      ]);
      for (const result of results) {
        if (result.status === "rejected") {
          errors.push(
            String((result.reason as Error)?.message ?? result.reason),
          );
        }
      }
      // The ISSUE delivery, the verification and the put-away never wait
      // for the order: they always happen.
      for (const at of [5, 6, 7]) {
        const result = results[at];
        if (
          result?.status === "fulfilled" &&
          !(result.value as { ok: boolean }).ok
        ) {
          errors.push(`round ${round}, ${at}: ${JSON.stringify(result.value)}`);
        }
      }
      // Whatever won, the order closes in the end and lets go of everything.
      const closed = await closeProductionOrder(owner, id, "Al final");
      if (!closed.ok) errors.push(`round ${round}: ${JSON.stringify(closed)}`);
      const held = await db.stockReservation.count({
        where: {
          sourceType: "production_order_line",
          sourceId: { in: (await production.linesOf(id)).map((l) => l.id) },
          state: "ACTIVE",
        },
      });
      if (held > 0) errors.push(`round ${round}: ${held} still set aside`);
    }
    expect(errors).toEqual([]);
    expect(await reconcileStock(owner.organizationId)).toEqual([]);
    expect(await reconcileValue(owner.organizationId)).toEqual([]);
  }, 300_000);
  it("an outbound order that waits for production never deadlocks: release, accept, verify, cancel, close, ask again, stop waiting and picks from the area (WMS-79)", async () => {
    const { owner, area, shelf, crate, board, screw } =
      await production.workshop([
        "inventory",
        "warehouse",
        "analytics",
        "production",
      ]);
    await production.setting(owner, "production.report.photo", "off");
    await production.setting(owner, "inventory.outbound.make_to_order", "on");
    await production.enter(owner, board, shelf, "5000");
    await production.enter(owner, screw, shelf, "5000");
    const other = await production.product(owner, "Otro");
    await production.enter(owner, other, shelf, "500");
    const errors: string[] = [];
    const outbound = async (lines: [string, string][]) => {
      const made = await createOutboundOrder(owner, { recipient: "Cliente" });
      if (!made.ok) throw new Error(JSON.stringify(made));
      for (const [productId, quantity] of lines) {
        await setOutboundLine(owner, made.orderId, { productId, quantity });
      }
      return made.orderId;
    };
    const waiting = async (quantity: string) => {
      const id = await outbound([[crate, quantity]]);
      const done = await releaseOutboundOrder(owner, id, { makeToOrder });
      if (!done.ok) throw new Error(JSON.stringify(done));
      const request = await db.productionRequest.findFirstOrThrow({
        where: { lineWait: { orderId: id }, status: "SUBMITTED" },
      });
      return { id, requestId: request.id };
    };
    for (let round = 0; round < 6; round++) {
      // What earlier rounds left free is set aside first, so each order
      // below waits for production.
      const sink = await outbound([[crate, "10000"]]);
      await releaseOutboundOrder(owner, sink, { takeWhatThereIs: true });
      // A: its lot reported and in verification.
      const a = await waiting("4");
      const accepted = await acceptProductionRequest(owner, a.requestId);
      if (!accepted.ok) throw new Error(JSON.stringify(accepted));
      const report = await reportProduction(owner, accepted.orderId!, {
        good: "4",
        idempotencyKey: newId(),
      });
      if (!report.ok) throw new Error(JSON.stringify(report));
      const lot = await db.productionReportLine.findFirstOrThrow({
        where: { reportId: report.reportId, kind: "OUTPUT" },
      });
      const started = await startInspection(owner, {
        productId: crate,
        locationId: area,
        origin: "PRODUCTION",
        lineId: lot.id,
        idempotencyKey: newId(),
      });
      if (!started.ok) throw new Error(JSON.stringify(started));
      // B: a draft of the same product and another one; C, D, E: waiting.
      const b = await outbound([
        [crate, "3"],
        [other, "2"],
      ]);
      const c = await waiting("2");
      const d = await waiting("2");
      await rejectProductionRequest(owner, d.requestId, "Sin turno");
      const e = await waiting("2");
      // F: a production order of the same product, ready to close.
      const f = await production.order(owner, crate, area, "2");
      await releaseProductionOrder(owner, f);
      await reportProduction(owner, f, { good: "1", idempotencyKey: newId() });
      // G: a pick from the area of a finished lot (crate free there).
      await production.enter(owner, crate, area, "2");
      const g = await outbound([[crate, "2"]]);
      await releaseOutboundOrder(owner, g, { makeToOrder });
      const pick = await db.warehouseTask.findFirstOrThrow({
        where: { kind: "PICK", outboundLine: { orderId: g } },
      });
      await acceptTask(owner, pick.id);
      const from = await db.location.findUniqueOrThrow({
        where: { id: pick.fromLocationId },
      });
      await confirmPick(owner, pick.id, {
        productCode: (await db.product.findUniqueOrThrow({
          where: { id: crate },
        }))!.sku,
        locationCode: from.name,
        quantity: pick.quantity!.toString(),
      });
      const results = await Promise.allSettled([
        decideInspection(owner, {
          inspectionId: started.inspectionId,
          idempotencyKey: newId(),
          outcomes: [
            { status: "AVAILABLE", quantity: "4", toLocationId: area },
          ],
        }),
        cancelOutboundOrder(owner, a.id, "Prueba de candados"),
        releaseOutboundOrder(owner, b, {
          takeWhatThereIs: true,
          makeToOrder,
        }),
        acceptProductionRequest(owner, c.requestId),
        cancelOutboundOrder(owner, c.id, "Prueba"),
        askProductionAgain(owner, d.id, { makeToOrder }),
        stopWaitingForProduction(owner, e.id, "Prueba de candados", {
          makeToOrder,
        }),
        // Accepting against stopping the wait of the same order.
        acceptProductionRequest(owner, e.requestId),
        // Setting aside what is free for an order that waits.
        reserveWhatThereIs(owner, d.id),
        closeProductionOrder(owner, f, "Prueba de candados"),
        deliverTask(owner, pick.id),
      ]);
      results.forEach((result, at) => {
        if (result.status === "rejected") {
          errors.push(
            `round ${round}, ${at}: ${String((result.reason as Error)?.message ?? result.reason)}`,
          );
        }
      });
      // Nothing set aside for a cancelled order.
      const lines = await db.outboundOrderLine.findMany({
        where: { orderId: { in: [a.id, c.id] } },
        include: { order: true },
      });
      for (const line of lines) {
        if (line.order.status !== "CANCELLED") continue;
        const held = await db.stockReservation.count({
          where: { sourceId: line.id, state: "ACTIVE" },
        });
        if (held > 0) errors.push(`round ${round}: cancelled order holds`);
      }
      // Never two open waits nor two active requests for one line.
      const open = await db.productionRequest.groupBy({
        by: ["lineWaitId"],
        where: { status: "SUBMITTED", lineWaitId: { not: null } },
        _count: { _all: true },
      });
      if (open.some((row) => row._count._all > 1)) {
        errors.push(`round ${round}: two requests for one wait`);
      }
      // Whoever won between accepting and closing the wait, no request is
      // left asked for a wait that no longer waits.
      const orphan = await db.productionRequest.count({
        where: {
          status: "SUBMITTED",
          lineWait: { status: { not: "OPEN" } },
        },
      });
      if (orphan > 0) errors.push(`round ${round}: request left asked`);
    }
    expect(errors).toEqual([]);
    expect(await reconcileStock(owner.organizationId)).toEqual([]);
    expect(await reconcileValue(owner.organizationId)).toEqual([]);
  }, 300_000);

  it("«Apartar lo que ya hay» never deadlocks with the verification of the linked lot, cross-docking to the same line, cancelling the order nor itself (WMS-79)", async () => {
    const { owner, area, shelf, crate, board, screw } =
      await production.workshop([
        "inventory",
        "warehouse",
        "analytics",
        "production",
      ]);
    await production.setting(owner, "production.report.photo", "off");
    await production.setting(owner, "inventory.outbound.make_to_order", "on");
    await production.setting(owner, "inventory.crossdock.mode", "on");
    await production.enter(owner, board, shelf, "5000");
    await production.enter(owner, screw, shelf, "5000");
    const general = await db.location.findFirstOrThrow({
      where: { organizationId: owner.organizationId, isDefault: true },
    });
    const errors: string[] = [];
    for (let round = 0; round < 6; round++) {
      const sink = await createOutboundOrder(owner, { recipient: "Resto" });
      if (!sink.ok) throw new Error("setup");
      await setOutboundLine(owner, sink.orderId, {
        productId: crate,
        quantity: "10000",
      });
      await releaseOutboundOrder(owner, sink.orderId, {
        takeWhatThereIs: true,
      });
      const made = await createOutboundOrder(owner, { recipient: "Cliente" });
      if (!made.ok) throw new Error("setup");
      await setOutboundLine(owner, made.orderId, {
        productId: crate,
        quantity: "6",
      });
      const released = await releaseOutboundOrder(owner, made.orderId, {
        makeToOrder,
      });
      if (!released.ok) throw new Error(JSON.stringify(released));
      const request = await db.productionRequest.findFirstOrThrow({
        where: { lineWait: { orderId: made.orderId } },
      });
      const accepted = await acceptProductionRequest(owner, request.id);
      if (!accepted.ok) throw new Error(JSON.stringify(accepted));
      const report = await reportProduction(owner, accepted.orderId!, {
        good: "3",
        idempotencyKey: newId(),
      });
      if (!report.ok) throw new Error(JSON.stringify(report));
      const lot = await db.productionReportLine.findFirstOrThrow({
        where: { reportId: report.reportId, kind: "OUTPUT" },
      });
      const started = await startInspection(owner, {
        productId: crate,
        locationId: area,
        origin: "PRODUCTION",
        lineId: lot.id,
        idempotencyKey: newId(),
      });
      if (!started.ok) throw new Error(JSON.stringify(started));
      // Free stock on a shelf for «Apartar lo que ya hay».
      await production.enter(owner, crate, shelf, "2");
      const results = await Promise.allSettled([
        reserveWhatThereIs(owner, made.orderId),
        reserveWhatThereIs(owner, made.orderId),
        decideInspection(owner, {
          inspectionId: started.inspectionId,
          idempotencyKey: newId(),
          outcomes: [
            { status: "AVAILABLE", quantity: "3", toLocationId: area },
          ],
        }),
        registerEntry(owner, {
          productId: crate,
          locationId: general.id,
          quantity: "2",
          acceptRepeat: true,
        }),
        round % 2 === 0
          ? cancelOutboundOrder(owner, made.orderId, "Prueba de candados")
          : Promise.resolve({ ok: true }),
      ]);
      results.forEach((result, at) => {
        if (result.status === "rejected") {
          errors.push(
            `round ${round}, ${at}: ${String((result.reason as Error)?.message ?? result.reason)}`,
          );
        }
      });
      // Never more set aside for the line than it asks.
      const line = await db.outboundOrderLine.findFirstOrThrow({
        where: { orderId: made.orderId },
        include: { order: true },
      });
      const held = await db.stockReservation.aggregate({
        where: { sourceId: line.id, state: "ACTIVE" },
        _sum: { remaining: true },
      });
      const total = Number(held._sum.remaining ?? 0);
      if (line.order.status === "CANCELLED" ? total !== 0 : total > 6) {
        errors.push(`round ${round}: ${total} set aside`);
      }
    }
    expect(errors).toEqual([]);
    expect(await reconcileStock(owner.organizationId)).toEqual([]);
    expect(await reconcileValue(owner.organizationId)).toEqual([]);
  }, 300_000);
  it("a rework order never deadlocks nor holds twice: release, report, reversal, cancel, status changes and disposals of the same pieces (WMS-29B)", async () => {
    const { owner } = await production.company();
    await production.setting(owner, "production.report.photo", "optional");
    const area = await production.place(owner, "Taller", {
      type: "PRODUCTION",
    });
    const shelf = await production.place(owner, "Rack");
    const chair = await production.product(owner, "Silla");
    const spring = await production.product(owner, "Resorte");
    const springSku = (
      await db.product.findFirstOrThrow({ where: { id: spring } })
    ).sku;
    await production.enter(owner, chair, shelf, "120");
    await production.enter(owner, spring, shelf, "300");
    const damaged = await changeStockStatus(owner, {
      productId: chair,
      locationId: shelf,
      from: "AVAILABLE",
      to: "DAMAGED",
      quantity: "80",
      reason: "Golpeadas",
      idempotencyKey: newId(),
    });
    if (!damaged.ok) throw new Error(JSON.stringify(damaged));
    const source = [chair, shelf, "DAMAGED", ""].join(".");
    const draft = async (quantity: string) => {
      const made = await createReworkOrder(owner, {
        source,
        quantity,
        areaLocationId: area,
        parts: `${springSku} ${Number(quantity) * 2}`,
      });
      if (!made.ok) throw new Error(JSON.stringify(made));
      return made.orderId;
    };
    const errors: string[] = [];
    let previous: string | null = null;
    for (let round = 0; round < 6; round++) {
      const working = await draft("3");
      const released = await releaseProductionOrder(owner, working);
      if (!released.ok) throw new Error(JSON.stringify(released));
      const first = await draft("2");
      const second = await draft("2");
      const toCancel = await draft("1");
      expect((await releaseProductionOrder(owner, toCancel)).ok).toBe(true);
      const toReverse: string | null = previous;
      const results = await Promise.allSettled([
        reportProduction(owner, working, {
          good: "2",
          idempotencyKey: newId(),
        }),
        releaseProductionOrder(owner, first),
        releaseProductionOrder(owner, second),
        cancelProductionOrder(owner, toCancel, "Ya no se restaura"),
        changeStockStatus(owner, {
          productId: chair,
          locationId: shelf,
          from: "DAMAGED",
          to: "REPAIR",
          quantity: "1",
          reason: "A restauración",
          idempotencyKey: newId(),
        }),
        disposeStock(owner, {
          productId: chair,
          locationId: shelf,
          status: "DAMAGED",
          quantity: "1",
          reason: "Sin arreglo",
          idempotencyKey: newId(),
        }),
        registerExit(owner, {
          productId: spring,
          locationId: shelf,
          quantity: "1",
        }),
        toReverse
          ? reverseProductionReport(owner, toReverse, "Prueba de candados")
          : Promise.resolve(null),
      ]);
      for (const result of results) {
        if (result.status === "rejected") {
          errors.push(
            String((result.reason as Error)?.message ?? result.reason),
          );
        }
      }
      const reported = results[0] as PromiseSettledResult<
        Awaited<ReturnType<typeof reportProduction>>
      >;
      previous =
        reported.status === "fulfilled" && reported.value.ok
          ? reported.value.reportId
          : null;
      const balance = await db.stockBalance.findFirst({
        where: { productId: chair, locationId: shelf, status: "DAMAGED" },
      });
      const held = await db.stockHold.aggregate({
        where: {
          productId: chair,
          locationId: shelf,
          status: "DAMAGED",
          state: "ACTIVE",
        },
        _sum: { remaining: true },
      });
      if (Number(held._sum.remaining ?? 0) > Number(balance?.quantity ?? 0)) {
        errors.push(`round ${round}: holds over the balance`);
      }
    }
    expect(errors).toEqual([]);
    expect(await reconcileStock(owner.organizationId)).toEqual([]);
    expect(await reconcileValue(owner.organizationId)).toEqual([]);
  }, 300_000);
});
