import { expect } from "vitest";

import { newId } from "@/lib";
import {
  acceptTask,
  applyCount,
  captureCount,
  confirmPick,
  createOutboundOrder,
  createShipment,
  deliverTask,
  dispatchShipment,
  getOutboundOrder,
  getStockTotals,
  openCount,
  reconcileStock,
  reconcileValue,
  registerAdjustment,
  registerEntry,
  registerExit,
  releaseOutboundOrder,
  setOutboundLine,
} from "@/modules/inventory";
import {
  closeProductionOrder,
  getProductionOrder,
  releaseProductionOrder,
  reportProduction,
} from "@/modules/production";
import {
  addOrderLine,
  createPurchaseOrder,
  receivePurchaseOrder,
  submitPurchaseOrder,
} from "@/modules/purchasing";
import { createDefect, listDefects } from "@/modules/quality";
import { moduleRegistry } from "@/modules/registry";
import { listTeamMembers } from "@/platform/authorization";
import { getPlanOverview } from "@/platform/billing";
import { createProduct } from "@/platform/catalog";
import { createSupplier } from "@/platform/contacts";
import { getDefaultLocation } from "@/platform/locations";
import { db } from "@/server";

import type { Actor } from "../setup/modules";
import {
  enter,
  order,
  place,
  product,
  recipe,
  setting,
} from "../setup/production";
import { decideInspection, startInspection } from "../setup/quality";

let skus = 0;
const sku = (prefix: string) => `${prefix}-${++skus}-${Date.now() % 100000}`;

function done<T extends { ok: boolean }>(result: T): Extract<T, { ok: true }> {
  if (!result.ok) throw new Error(JSON.stringify(result));
  return result as Extract<T, { ok: true }>;
}

const totalOf = async (actor: Actor, productId: string) =>
  (await getStockTotals(actor, [productId]))[productId] ?? "0";

export async function inventoryJourney(actor: Actor): Promise<void> {
  const general = (await getDefaultLocation(actor))!;
  const { productId } = done(
    await createProduct(actor, { sku: sku("INV"), name: "Pieza" }),
  );
  const at = { productId, locationId: general.id };
  done(await registerEntry(actor, { ...at, quantity: "100" }));
  done(await registerExit(actor, { ...at, quantity: "10" }));

  const { orderId } = done(
    await createOutboundOrder(actor, { recipient: "Cliente" }),
  );
  done(await setOutboundLine(actor, orderId, { productId, quantity: "30" }));
  done(await releaseOutboundOrder(actor, orderId));
  const tasks = await db.warehouseTask.findMany({
    where: { kind: "PICK", outboundLine: { orderId } },
    include: { product: true, fromLocation: true },
  });
  expect(tasks).toHaveLength(1);
  for (const task of tasks) {
    done(await acceptTask(actor, task.id));
    done(
      await confirmPick(actor, task.id, {
        productCode: task.product!.sku,
        locationCode: task.fromLocation.name,
        quantity: task.quantity!.toString(),
      }),
    );
    done(await deliverTask(actor, task.id));
  }
  const { shipmentId } = done(
    await createShipment(actor, { orderIds: [orderId] }),
  );
  done(await dispatchShipment(actor, shipmentId));
  expect((await getOutboundOrder(actor, orderId))?.status).toBe("SHIPPED");
  expect(await totalOf(actor, productId)).toBe("60");

  const { countId } = done(await openCount(actor, { locationId: general.id }));
  done(await captureCount(actor, { countId, productId, quantity: "58" }));
  done(
    await applyCount(actor, {
      countId,
      reason: "Conteo del recorrido",
      reviewed: true,
    }),
  );
  done(
    await registerAdjustment(actor, {
      ...at,
      quantity: "59",
      reason: "Ajuste del recorrido",
    }),
  );
  expect(await totalOf(actor, productId)).toBe("59");
}

export async function purchasingJourney(actor: Actor): Promise<void> {
  const { productId } = done(
    await createProduct(actor, { sku: sku("CMP"), name: "Insumo" }),
  );
  const { supplierId } = done(
    await createSupplier(actor, { name: `Proveedor ${newId().slice(-6)}` }),
  );
  const { orderId } = done(await createPurchaseOrder(actor, { supplierId }));
  done(
    await addOrderLine(actor, orderId, {
      productId,
      capture: "base",
      quantity: "25",
    }),
  );
  done(await submitPurchaseOrder(actor, orderId));
  const received = done(
    await receivePurchaseOrder(actor, orderId, { idempotencyKey: newId() }),
  );
  expect(received).toMatchObject({ status: "RECEIVED" });
  expect(await totalOf(actor, productId)).toBe("25");
}

export async function productionJourney(
  actor: Actor,
  options: { quality: boolean; warehouse: boolean },
): Promise<void> {
  await setting(actor, "production.report.photo", "optional");
  const shelf = options.warehouse
    ? await place(actor, "Rack")
    : (await getDefaultLocation(actor))!.id;
  const crate = await product(actor, "Crate");
  const board = await product(actor, "Tabla");
  await recipe(actor, crate, [[board, "4"]]);
  await enter(actor, board, shelf, "100");

  const orderId = await order(
    actor,
    crate,
    options.warehouse
      ? await place(actor, "Línea", { type: "PRODUCTION" })
      : "",
    "5",
  );
  const area = (await getProductionOrder(actor, orderId))!.areaLocationId;
  if (!options.warehouse) {
    expect(
      await db.location.findMany({
        where: { organizationId: actor.organizationId, type: "PRODUCTION" },
        select: { id: true, name: true, parentId: true },
      }),
    ).toEqual([{ id: area, name: "Producción", parentId: null }]);
  }
  done(await releaseProductionOrder(actor, orderId));
  const { reportId } = done(
    await reportProduction(actor, orderId, {
      good: "3",
      idempotencyKey: newId(),
    }),
  );
  const line = await db.productionReportLine.findFirstOrThrow({
    where: { reportId, kind: "OUTPUT" },
  });
  const { inspectionId } = done(
    await startInspection(actor, {
      productId: crate,
      locationId: area,
      origin: "PRODUCTION",
      lineId: line.id,
      idempotencyKey: newId(),
    }),
  );
  done(
    await decideInspection(actor, {
      inspectionId,
      idempotencyKey: newId(),
      outcomes: [{ status: "AVAILABLE", quantity: "3" }],
    }),
  );
  const inspection = await db.qualityInspection.findUniqueOrThrow({
    where: { id: inspectionId },
  });
  expect(inspection.byQuality).toBe(options.quality);
  expect(inspection.state).toBe("DECIDED");

  done(await closeProductionOrder(actor, orderId, "Faltó material"));
  expect((await getProductionOrder(actor, orderId))?.status).toBe("CLOSED");
  expect(await totalOf(actor, crate)).toBe("3");
  expect(await totalOf(actor, board)).toBe("88");
}

export async function qualityJourney(actor: Actor): Promise<void> {
  done(await createDefect(actor, { name: `Rayón ${newId().slice(-6)}` }));
  expect((await listDefects(actor)).inUse.length).toBeGreaterThan(0);
}

export async function coreJourney(
  actor: Actor,
  modules: readonly string[],
): Promise<void> {
  const team = await listTeamMembers(actor.organizationId, actor.userId);
  expect(team).toHaveLength(1);
  expect(team[0]).toMatchObject({ userId: actor.userId, isOwner: true });
  const plan = await getPlanOverview(moduleRegistry, actor.organizationId);
  expect(plan.hasPlan).toBe(modules.length > 0);
  expect(plan.status).toBe(modules.length > 0 ? "active" : "none");
  if (modules.length === 0) {
    const general = await db.location.findFirstOrThrow({
      where: { organizationId: actor.organizationId, isDefault: true },
    });
    await expect(getDefaultLocation(actor)).rejects.toMatchObject({
      code: "module_not_contracted",
    });
    await expect(
      registerEntry(actor, {
        productId: newId(),
        locationId: general.id,
        quantity: "1",
      }),
    ).rejects.toMatchObject({ code: "module_not_contracted" });
  }
}

export async function journeysOf(
  actor: Actor,
  modules: readonly string[],
): Promise<void> {
  await coreJourney(actor, modules);
  if (modules.includes("inventory")) await inventoryJourney(actor);
  if (modules.includes("purchasing")) await purchasingJourney(actor);
  if (modules.includes("production")) {
    await productionJourney(actor, {
      quality: modules.includes("quality"),
      warehouse: modules.includes("warehouse"),
    });
  }
  if (modules.includes("quality")) await qualityJourney(actor);
}

export async function expectBalanced(organizationId: string): Promise<void> {
  expect(await reconcileStock(organizationId)).toEqual([]);
  expect(await reconcileValue(organizationId)).toEqual([]);
}

export async function rowsOfModules(
  organizationId: string,
): Promise<Record<string, number>> {
  const where = { organizationId };
  return {
    purchasing:
      (await db.purchaseOrder.count({ where })) +
      (await db.purchaseReceipt.count({ where })),
    production:
      (await db.productionOrder.count({ where })) +
      (await db.recipe.count({ where })),
    quality:
      (await db.qualityDefect.count({ where })) +
      (await db.qualityPlan.count({ where })) +
      (await db.qualityInspection.count({
        where: { ...where, byQuality: true },
      })),
  };
}
