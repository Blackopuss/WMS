import { afterAll, afterEach, describe, expect, it } from "vitest";

import { getOutboundOrder } from "@/modules/inventory";
import { getProductionOrder, listProductionOrders } from "@/modules/production";
import { getPurchaseOrder, listPurchaseOrders } from "@/modules/purchasing";
import { listDefects } from "@/modules/quality";
import { listProducts } from "@/platform/catalog";
import {
  getEntitlements,
  invalidateEntitlements,
} from "@/platform/entitlements";
import { db } from "@/server";

import {
  MODULE_IDS,
  companyWith,
  memberWith,
  validCombinations,
} from "../setup/modules";
import { expectBalanced, journeysOf, rowsOfModules } from "./journeys";

afterEach(() => invalidateEntitlements());
afterAll(() => db.$disconnect());

const ALL = validCombinations().at(-1)!;

describe("two companies with different modules at the same time", () => {
  it("each one works with its own modules and never reaches the other's data or modules", async () => {
    const [full, base] = await Promise.all([
      companyWith(ALL),
      companyWith(["inventory"]),
    ]);
    await Promise.all([journeysOf(full, ALL), journeysOf(base, ["inventory"])]);
    await expectBalanced(full.organizationId);
    await expectBalanced(base.organizationId);

    const fullState = await getEntitlements(full.organizationId);
    const baseState = await getEntitlements(base.organizationId);
    for (const id of MODULE_IDS) {
      expect(fullState.moduleState(id), id).toBe("active");
      expect(baseState.moduleState(id), id).toBe(
        id === "inventory" ? "active" : "none",
      );
    }
    expect(await rowsOfModules(base.organizationId)).toEqual({
      purchasing: 0,
      production: 0,
      quality: 0,
    });

    const purchase = await db.purchaseOrder.findFirstOrThrow({
      where: { organizationId: full.organizationId },
    });
    const production = await db.productionOrder.findFirstOrThrow({
      where: { organizationId: full.organizationId },
    });
    const outboundOfFull = await db.outboundOrder.findFirstOrThrow({
      where: { organizationId: full.organizationId },
    });
    const outboundOfBase = await db.outboundOrder.findFirstOrThrow({
      where: { organizationId: base.organizationId },
    });

    await expect(getPurchaseOrder(base, purchase.id)).rejects.toMatchObject({
      code: "module_not_contracted",
    });
    await expect(getProductionOrder(base, production.id)).rejects.toMatchObject(
      { code: "module_not_contracted" },
    );
    await expect(listDefects(base)).rejects.toMatchObject({
      code: "module_not_contracted",
    });
    expect(await getOutboundOrder(base, outboundOfFull.id)).toBeNull();
    expect(await getOutboundOrder(full, outboundOfBase.id)).toBeNull();

    const productsOfBase = await db.product.findMany({
      where: { organizationId: base.organizationId },
      select: { id: true },
    });
    const seenByFull = await listProducts(full, {});
    const idsSeenByFull = new Set(seenByFull.items.map((item) => item.id));
    for (const product of productsOfBase) {
      expect(idsSeenByFull.has(product.id)).toBe(false);
    }
  }, 300_000);

  it("the titular of one company is nobody in the other, whatever its modules", async () => {
    const full = await companyWith(ALL);
    const base = await companyWith(["inventory"]);
    const stranger = {
      organizationId: full.organizationId,
      userId: base.userId,
    };
    await expect(listPurchaseOrders(stranger)).rejects.toMatchObject({
      code: "permission_denied",
    });
    await expect(listProductionOrders(stranger)).rejects.toMatchObject({
      code: "permission_denied",
    });
    await expect(listProducts(stranger, {})).rejects.toMatchObject({
      code: "permission_denied",
    });
  });

  it("a person in both companies gets in each one only that company's modules", async () => {
    const full = await companyWith(ALL);
    const base = await companyWith(["inventory"]);
    const inFull = await memberWith(full.organizationId, ["administrator"]);
    const inBase = await memberWith(
      base.organizationId,
      ["administrator"],
      inFull.userId,
    );
    expect((await listPurchaseOrders(inFull)).total).toBe(0);
    expect((await listProductionOrders(inFull)).total).toBe(0);
    await expect(listPurchaseOrders(inBase)).rejects.toMatchObject({
      code: "module_not_contracted",
    });
    await expect(listProductionOrders(inBase)).rejects.toMatchObject({
      code: "module_not_contracted",
    });
    expect((await listProducts(inBase, {})).total).toBe(0);
  });
});
