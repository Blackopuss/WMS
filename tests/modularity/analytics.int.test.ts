import { afterAll, afterEach, describe, expect, it } from "vitest";

import {
  buildExport,
  getCountAccuracy,
  getIndicatorsByFacility,
  getWarehouseIndicators,
} from "@/modules/inventory";
import {
  getEntitlements,
  invalidateEntitlements,
} from "@/platform/entitlements";
import { db } from "@/server";

import { companyWith, type Actor } from "../setup/modules";

const DAY = 24 * 60 * 60 * 1000;
const ALL = ["inventory", "warehouse", "analytics"];

const calls = (actor: Actor) => ({
  warehouse: () => getWarehouseIndicators(actor, { preset: "7" }),
  byFacility: () => getIndicatorsByFacility(actor, { preset: "7" }),
  accuracy: () => getCountAccuracy(actor, {}),
  file: () =>
    buildExport(actor, {
      kind: "indicadores",
      format: "csv",
      indicators: { preset: "7" },
    }),
});

async function expectAllRefused(actor: Actor, code: string) {
  for (const [name, call] of Object.entries(calls(actor))) {
    await expect(call(), name).rejects.toMatchObject({ code });
  }
}

const setAnalyticsUntil = (organizationId: string, until: Date) =>
  db.entitlement.updateMany({
    where: { organizationId, kind: "MODULE", key: "analytics" },
    data: { validFrom: new Date(Date.now() - 10 * DAY), validUntil: until },
  });

afterEach(() => invalidateEntitlements());
afterAll(() => db.$disconnect());

describe("Analítica (MOD-C1, ADR 0110, D-6)", () => {
  it("without Analítica there are no indicators nor file", async () => {
    const owner = await companyWith(["inventory", "warehouse"]);
    await expectAllRefused(owner, "module_not_contracted");
  });

  it("lapsed, everything refuses with its own reason and returns as it was when renewed", async () => {
    const owner = await companyWith(ALL);
    const before = await getWarehouseIndicators(owner, { preset: "7" });
    await setAnalyticsUntil(owner.organizationId, new Date(Date.now() - DAY));
    invalidateEntitlements(owner.organizationId);
    expect(
      (await getEntitlements(owner.organizationId)).moduleState("analytics"),
    ).toBe("read_only");
    expect(
      (await getEntitlements(owner.organizationId)).moduleState("inventory"),
    ).toBe("active");
    await expectAllRefused(owner, "module_lapsed");
    await setAnalyticsUntil(
      owner.organizationId,
      new Date(Date.now() + 30 * DAY),
    );
    invalidateEntitlements(owner.organizationId);
    const after = await getWarehouseIndicators(owner, { preset: "7" });
    expect(after.orders).toEqual(before.orders);
    expect(after.exits).toEqual(before.exits);
    expect(after.idle).toEqual(before.idle);
    expect((await calls(owner).file()).ok).toBe(true);
  });

  it("the file reads the entitlements without the memory of the process", async () => {
    const owner = await companyWith(ALL);
    await getWarehouseIndicators(owner, { preset: "7" });
    await setAnalyticsUntil(owner.organizationId, new Date(Date.now() - DAY));
    await expect(calls(owner).file()).rejects.toMatchObject({
      code: "module_lapsed",
    });
  });

  it("without Almacén avanzado the blocks of zones and put-away are not worked out, nor the view by warehouse", async () => {
    const owner = await companyWith(["inventory", "analytics"]);
    const kpi = await getWarehouseIndicators(owner, { preset: "7" });
    expect(kpi.zones).toEqual([]);
    expect(kpi.receiving.withTasks).toBe(false);
    await expect(
      getIndicatorsByFacility(owner, { preset: "7" }),
    ).rejects.toMatchObject({ code: "module_not_contracted" });
    expect((await calls(owner).file()).ok).toBe(true);
    const withIt = await companyWith(ALL);
    expect(
      (await getIndicatorsByFacility(withIt, { preset: "7" })).rows,
    ).toHaveLength(1);
  });
});
