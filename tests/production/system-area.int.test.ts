import { afterAll, afterEach, describe, expect, it } from "vitest";

import { createProductionOrder } from "@/modules/production";
import { invalidateEntitlements } from "@/platform/entitlements";
import {
  PRODUCTION_AREA_NAME,
  productionAreaWhenNone,
} from "@/platform/locations";
import { db } from "@/server";

import { company, enter, place, product, recipe } from "../setup/production";

const WITHOUT_WAREHOUSE = ["inventory", "production"];

const areasOf = (organizationId: string, facilityId: string) =>
  db.location.findMany({
    where: {
      organizationId,
      facilityId,
      type: "PRODUCTION",
      archivedAt: null,
    },
    select: { id: true, name: true, parentId: true },
  });

afterEach(() => invalidateEntitlements());
afterAll(() => db.$disconnect());

describe("the system production area (MOD-C1, ADR 0110, section 7)", () => {
  it("orders created at once without Almacén avanzado share one area at the root", async () => {
    for (let round = 0; round < 5; round++) {
      const { owner, facilityId } = await company(WITHOUT_WAREHOUSE);
      const board = await product(owner, "Tabla");
      const crate = await product(owner, "Caja");
      await recipe(owner, crate, [[board, "1"]]);
      const results = await Promise.all(
        Array.from({ length: 4 }, () =>
          createProductionOrder(owner, {
            productId: crate,
            quantity: "1",
            areaLocationId: "",
          }),
        ),
      );
      expect(results.every((result) => result.ok)).toBe(true);
      const areas = await areasOf(owner.organizationId, facilityId);
      expect(areas).toHaveLength(1);
      expect(areas[0]).toMatchObject({
        name: PRODUCTION_AREA_NAME,
        parentId: null,
      });
      const orders = await db.productionOrder.findMany({
        where: { organizationId: owner.organizationId },
        select: { areaLocationId: true },
      });
      expect(new Set(orders.map((each) => each.areaLocationId))).toEqual(
        new Set([areas[0]!.id]),
      );
    }
  }, 180_000);

  it("is not created when the warehouse already has an area", async () => {
    const { owner, facilityId } = await company();
    const area = await place(owner, "Línea", { type: "PRODUCTION" });
    expect(
      await productionAreaWhenNone(owner.organizationId, facilityId),
    ).toBeNull();
    expect(await areasOf(owner.organizationId, facilityId)).toEqual([
      expect.objectContaining({ id: area }),
    ]);
  });

  it("takes a free name when «Producción» is already used by another place", async () => {
    const { owner, facilityId } = await company();
    const zone = await place(owner, "Zona");
    await db.location.update({
      where: { id: zone },
      data: { name: PRODUCTION_AREA_NAME },
    });
    const id = await productionAreaWhenNone(owner.organizationId, facilityId);
    expect(id).not.toBeNull();
    const created = await db.location.findUniqueOrThrow({
      where: { id: id! },
      select: { name: true, type: true },
    });
    expect(created.type).toBe("PRODUCTION");
    expect(created.name).not.toBe(PRODUCTION_AREA_NAME);
  });

  it("the materials of an order in the system area come from General", async () => {
    const { owner, facilityId } = await company(WITHOUT_WAREHOUSE);
    const board = await product(owner, "Tabla");
    const crate = await product(owner, "Caja");
    await recipe(owner, crate, [[board, "2"]]);
    const general = await db.location.findFirstOrThrow({
      where: {
        organizationId: owner.organizationId,
        facilityId,
        isDefault: true,
      },
      select: { id: true },
    });
    await enter(owner, board, general.id, "10");
    const made = await createProductionOrder(owner, {
      productId: crate,
      quantity: "3",
      areaLocationId: "",
    });
    expect(made.ok).toBe(true);
    expect(await areasOf(owner.organizationId, facilityId)).toHaveLength(1);
  });
});
