import { afterAll, afterEach, describe, expect, it } from "vitest";

import {
  getEntitlements,
  invalidateEntitlements,
} from "@/platform/entitlements";
import {
  applyModulesGrantedWith,
  insertStatementOf,
  planModulesGrantedWith,
} from "@/platform/billing/granted-with";
import { db } from "@/server";

import { companyWith } from "../setup/modules";

const GRANTED = ["warehouse", "analytics"] as const;

const rowsOf = (organizationIds: string[]) =>
  db.entitlement.findMany({
    where: { organizationId: { in: organizationIds } },
    orderBy: [{ organizationId: "asc" }, { kind: "asc" }, { key: "asc" }],
    select: {
      id: true,
      organizationId: true,
      kind: true,
      key: true,
      value: true,
      validFrom: true,
      validUntil: true,
      subscriptionId: true,
      updatedAt: true,
    },
  });

afterEach(() => invalidateEntitlements());
afterAll(() => db.$disconnect());

describe("the entitlement migration of MOD-C1 (ADR 0110, section 9 and 14)", () => {
  it("only inserts, copies the validity and subscription of Inventario, and does not repeat", async () => {
    const legacy = await companyWith([
      "inventory",
      "purchasing",
      "production",
      "quality",
    ]);
    const until = new Date(Date.now() + 4 * 24 * 60 * 60 * 1000);
    await db.entitlement.updateMany({
      where: { organizationId: legacy.organizationId, kind: "MODULE" },
      data: { validUntil: until },
    });
    const done = await companyWith(["inventory", "warehouse", "analytics"]);
    const half = await companyWith(["inventory", "warehouse"]);
    const none = await companyWith([]);
    const ids = [
      legacy.organizationId,
      done.organizationId,
      half.organizationId,
      none.organizationId,
    ];
    const before = await rowsOf(ids);

    const planned = await planModulesGrantedWith("inventory", GRANTED, {
      organizationIds: ids,
    });
    expect(planned.map((row) => [row.organizationId, row.key]).sort()).toEqual(
      [
        [legacy.organizationId, "analytics"],
        [legacy.organizationId, "warehouse"],
        [half.organizationId, "analytics"],
      ].sort(),
    );
    const inventoryOf = (organizationId: string) =>
      before.find(
        (row) =>
          row.organizationId === organizationId &&
          row.kind === "MODULE" &&
          row.key === "inventory",
      )!;
    for (const row of planned) {
      const base = inventoryOf(row.organizationId);
      expect(row.validFrom).toEqual(base.validFrom);
      expect(row.validUntil).toEqual(base.validUntil);
      expect(row.subscriptionId).toBe(base.subscriptionId);
      const statement = insertStatementOf(row);
      expect(statement.startsWith("INSERT INTO `entitlement`")).toBe(true);
      expect(statement).toContain("WHERE NOT EXISTS");
      expect(statement).not.toMatch(/\b(UPDATE|DELETE)\b/);
    }
    expect(await rowsOf(ids)).toEqual(before);

    expect(
      (await getEntitlements(legacy.organizationId)).hasModule("warehouse"),
    ).toBe(false);
    expect(await applyModulesGrantedWith(planned)).toEqual({
      inserted: 3,
      skipped: 0,
    });
    invalidateEntitlements();
    const after = await rowsOf(ids);
    for (const row of before) {
      expect(after.find((each) => each.id === row.id)).toEqual(row);
    }
    expect(after).toHaveLength(before.length + 3);
    const legacyState = await getEntitlements(legacy.organizationId);
    for (const key of [
      "inventory",
      "warehouse",
      "analytics",
      "purchasing",
      "production",
      "quality",
    ]) {
      expect(legacyState.moduleState(key), key).toBe("active");
    }
    expect(
      (await getEntitlements(none.organizationId)).hasModule("warehouse"),
    ).toBe(false);

    expect(await applyModulesGrantedWith(planned)).toEqual({
      inserted: 0,
      skipped: 3,
    });
    expect(
      await planModulesGrantedWith("inventory", GRANTED, {
        organizationIds: ids,
      }),
    ).toEqual([]);
    expect(await rowsOf(ids)).toEqual(after);
  });
});
