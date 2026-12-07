import { afterAll, afterEach, describe, expect, it } from "vitest";

import { newId } from "@/lib";
import { getStockTotals, registerEntry } from "@/modules/inventory";
import { listProductionOrders } from "@/modules/production";
import {
  addOrderLine,
  createPurchaseOrder,
  listPurchaseOrders,
  receivePurchaseOrder,
  submitPurchaseOrder,
} from "@/modules/purchasing";
import { listDefects } from "@/modules/quality";
import { moduleOpenWork, moduleRegistry } from "@/modules/registry";
import {
  activateModule,
  deactivateModule,
  getPlanOverview,
} from "@/platform/billing";
import { createProduct } from "@/platform/catalog";
import { createSupplier } from "@/platform/contacts";
import {
  declareModuleDependencies,
  getEntitlements,
  invalidateEntitlements,
  setEntitlementClock,
} from "@/platform/entitlements";
import { getDefaultLocation } from "@/platform/locations";
import { db } from "@/server";

import {
  companyWith,
  grantModules,
  staffUser,
  type Actor,
} from "../setup/modules";
import { legacyGraph, underLegacyGraph } from "../setup/legacy-graph";
import { expectBalanced } from "./journeys";

afterEach(() => invalidateEntitlements());
afterAll(() => db.$disconnect());

function done<T extends { ok: boolean }>(result: T): Extract<T, { ok: true }> {
  if (!result.ok) throw new Error(JSON.stringify(result));
  return result as Extract<T, { ok: true }>;
}

async function openPurchase(actor: Actor) {
  const { productId } = done(
    await createProduct(actor, {
      sku: `LC-${newId().slice(-8)}`,
      name: "Insumo",
    }),
  );
  const { supplierId } = done(
    await createSupplier(actor, { name: `Proveedor ${newId().slice(-6)}` }),
  );
  const { orderId } = done(await createPurchaseOrder(actor, { supplierId }));
  done(
    await addOrderLine(actor, orderId, {
      productId,
      capture: "base",
      quantity: "40",
    }),
  );
  done(await submitPurchaseOrder(actor, orderId));
  return { productId, orderId };
}

async function purchasingRows(organizationId: string) {
  const where = { organizationId };
  return {
    orders: await db.purchaseOrder.count({ where }),
    lines: await db.purchaseOrderLine.count({ where }),
    receipts: await db.purchaseReceipt.count({ where }),
    suppliers: await db.contact.count({ where }),
    products: await db.product.count({ where }),
  };
}

const stateOf = async (organizationId: string, moduleId: string) =>
  (await getEntitlements(organizationId)).moduleState(moduleId);

describe("taking a module away and giving it back", () => {
  it("removing Compras with an open order warns first, keeps every row and leaves it read-only; giving it back lets the order be received", async () => {
    const actor = await companyWith(["inventory", "purchasing"]);
    const { productId, orderId } = await openPurchase(actor);
    const general = (await getDefaultLocation(actor))!;
    done(
      await registerEntry(actor, {
        productId,
        locationId: general.id,
        quantity: "5",
      }),
    );
    const before = await purchasingRows(actor.organizationId);

    const warned = await grantModules(actor.organizationId, ["inventory"], {
      openWork: moduleOpenWork,
    });
    expect(warned.ok).toBe(false);
    expect(await stateOf(actor.organizationId, "purchasing")).toBe("active");

    done(
      await grantModules(actor.organizationId, ["inventory"], {
        openWork: moduleOpenWork,
        acceptOpenWork: true,
      }),
    );
    invalidateEntitlements();
    expect(await stateOf(actor.organizationId, "purchasing")).toBe("read_only");
    expect(await stateOf(actor.organizationId, "inventory")).toBe("active");
    expect(await purchasingRows(actor.organizationId)).toEqual(before);

    const read = await listPurchaseOrders(actor);
    expect(read.total).toBe(1);
    await expect(
      receivePurchaseOrder(actor, orderId, { idempotencyKey: newId() }),
    ).rejects.toMatchObject({ code: "module_read_only" });
    expect((await getStockTotals(actor, [productId]))[productId]).toBe("5");
    expect(await purchasingRows(actor.organizationId)).toEqual(before);

    done(await grantModules(actor.organizationId, ["inventory", "purchasing"]));
    invalidateEntitlements();
    expect(await stateOf(actor.organizationId, "purchasing")).toBe("active");
    done(
      await receivePurchaseOrder(actor, orderId, { idempotencyKey: newId() }),
    );
    expect((await getStockTotals(actor, [productId]))[productId]).toBe("45");
    await expectBalanced(actor.organizationId);
  }, 120_000);

  it("a module that was never contracted has no rows and answers as not contracted, not as read-only", async () => {
    const actor = await companyWith(["inventory"]);
    await expect(listPurchaseOrders(actor)).rejects.toMatchObject({
      code: "module_not_contracted",
    });
    await expect(listProductionOrders(actor)).rejects.toMatchObject({
      code: "module_not_contracted",
    });
    await expect(listDefects(actor)).rejects.toMatchObject({
      code: "module_not_contracted",
    });
  });

  it("since MOD-C1 every module activates with Inventario alone, Producción leaves with Calidad active, and Inventario never leaves under them", async () => {
    const actor = await companyWith(["inventory"]);
    const staff = await staffUser();
    const change = { organizationId: actor.organizationId, actorUserId: staff };
    for (const contract of moduleRegistry.all) {
      if (contract.required) continue;
      expect(
        moduleRegistry.dependenciesOf(contract.id).map((each) => each.id),
        contract.id,
      ).toEqual(["inventory"]);
    }
    done(
      await activateModule(moduleRegistry, { ...change, moduleId: "quality" }),
    );
    done(
      await activateModule(moduleRegistry, {
        ...change,
        moduleId: "production",
      }),
    );
    done(
      await deactivateModule(moduleRegistry, {
        ...change,
        moduleId: "production",
      }),
    );
    expect(await stateOf(actor.organizationId, "quality")).toBe("active");
    expect(
      await deactivateModule(moduleRegistry, {
        ...change,
        moduleId: "inventory",
      }),
    ).toMatchObject({ ok: false });
  });

  it("a module cannot be activated without what it depends on, nor a dependency removed under it (test graph of MOD-B)", async () => {
    const registry = legacyGraph();
    const restore = declareModuleDependencies(registry);
    try {
      const actor = await companyWith(["inventory"]);
      const staff = await staffUser();
      const change = {
        organizationId: actor.organizationId,
        actorUserId: staff,
      };
      for (const contract of registry.all) {
        const needs = registry.dependenciesOf(contract.id);
        if (needs.every((dependency) => dependency.id === "inventory")) {
          continue;
        }
        expect(
          await activateModule(registry, { ...change, moduleId: contract.id }),
          contract.id,
        ).toMatchObject({ ok: false, reason: "missing_dependencies" });
      }
      done(
        await activateModule(registry, { ...change, moduleId: "production" }),
      );
      done(await activateModule(registry, { ...change, moduleId: "quality" }));
      expect(
        await deactivateModule(registry, { ...change, moduleId: "production" }),
      ).toMatchObject({ ok: false, reason: "has_dependents" });
      expect(
        await deactivateModule(registry, { ...change, moduleId: "inventory" }),
      ).toMatchObject({ ok: false });
    } finally {
      restore();
      invalidateEntitlements();
    }
  });
});

describe("rights the code does not know", () => {
  it("a module right with an unknown key changes nothing for the company", async () => {
    const actor = await companyWith(["inventory", "purchasing"]);
    await db.entitlement.create({
      data: {
        id: newId(),
        organizationId: actor.organizationId,
        kind: "MODULE",
        key: "fleet",
        validFrom: new Date(Date.now() - 60_000),
      },
    });
    invalidateEntitlements();
    const entitlements = await getEntitlements(actor.organizationId);
    expect(entitlements.moduleState("inventory")).toBe("active");
    expect(entitlements.moduleState("purchasing")).toBe("active");

    const overview = await getPlanOverview(
      moduleRegistry,
      actor.organizationId,
    );
    expect(JSON.stringify(overview)).not.toContain("fleet");
    expect((await listPurchaseOrders(actor)).total).toBe(0);
    done(await grantModules(actor.organizationId, ["inventory", "purchasing"]));
    invalidateEntitlements();
    expect(await stateOf(actor.organizationId, "purchasing")).toBe("active");
  });
});

describe("a dependency that ended (D-01, corrected in MOD-B; test graph of MOD-B)", () => {
  underLegacyGraph();
  let organizationId = "";
  const later = () => Date.now() + 3 * 24 * 60 * 60 * 1000;

  it("Producción granted until a date ends on time while Calidad has no end", async () => {
    const actor = await companyWith(["inventory"]);
    const staff = await staffUser();
    const change = { organizationId: actor.organizationId, actorUserId: staff };
    done(
      await activateModule(moduleRegistry, {
        ...change,
        moduleId: "production",
        validUntil: new Date(Date.now() + 24 * 60 * 60 * 1000),
      }),
    );
    done(
      await activateModule(moduleRegistry, { ...change, moduleId: "quality" }),
    );
    organizationId = actor.organizationId;
    const restore = setEntitlementClock(later);
    try {
      invalidateEntitlements();
      expect(await stateOf(organizationId, "production")).toBe("read_only");
    } finally {
      restore();
    }
  });

  it("D-01 (E-50): a module whose dependency ended stops being active", async () => {
    expect(organizationId).not.toBe("");
    const restore = setEntitlementClock(later);
    try {
      invalidateEntitlements();
      const state = await stateOf(organizationId, "quality");
      expect(state).toBe("read_only");
    } finally {
      restore();
    }
  });
});
