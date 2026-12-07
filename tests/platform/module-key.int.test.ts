import { afterAll, describe, expect, it } from "vitest";

import { ForbiddenError, newId } from "@/lib";
import { MATERIALS_MODE } from "@/modules/production";
import { moduleRegistry, operationSettings } from "@/modules/registry";
import {
  assertModuleInUse,
  assertModuleInUseWithin,
  provisionCompany,
} from "@/platform/billing";
import {
  getEntitlements,
  invalidateEntitlements,
} from "@/platform/entitlements";
import {
  getOperationSettings,
  readSetting,
  updateOperationSetting,
} from "@/platform/settings";
import { createOrganization } from "@/platform/tenancy";
import {
  db,
  forOrganization,
  LOCKING_TRANSACTION,
  shareOrganization,
} from "@/server";

const stamp = Date.now();
let counter = 0;
let staff = "";

async function newUser() {
  const user = await db.user.create({
    data: {
      id: newId(),
      name: "Persona",
      email: `llave.${++counter}.${stamp}@example.test`,
      emailVerified: true,
    },
  });
  return user.id;
}

async function company(modules: string[]) {
  const owner = await newUser();
  const created = await createOrganization(owner, {
    name: `Empresa llave ${counter}`,
    timeZone: "",
  });
  if (!created.ok) throw new Error("company setup failed");
  if (!staff) {
    staff = await newUser();
    await db.platformStaff.create({ data: { userId: staff, role: "ADMIN" } });
  }
  const result = await provisionCompany(
    moduleRegistry,
    staff,
    created.organizationId,
    {
      productLimit: 20,
      users: 10,
      modules,
      validUntil: null,
      reason: "Prueba de la llave de módulo",
    },
  );
  if (!result.ok) throw new Error("provision failed");
  return { organizationId: created.organizationId, userId: owner };
}

async function endModuleBehindTheCache(organizationId: string, key: string) {
  await db.entitlement.updateMany({
    where: { organizationId, kind: "MODULE", key },
    data: {
      validFrom: new Date(Date.now() - 60_000),
      validUntil: new Date(Date.now() - 1_000),
    },
  });
}

async function storeSetting(
  organizationId: string,
  userId: string,
  key: string,
  value: string,
) {
  await db.organizationSetting.create({
    data: {
      id: newId(),
      organizationId,
      key,
      value,
      updatedByUserId: userId,
    },
  });
}

async function storedValue(organizationId: string, key: string) {
  const row = await db.organizationSetting.findFirst({
    where: { organizationId, key },
    select: { value: true },
  });
  return row?.value ?? null;
}

afterAll(() => db.$disconnect());

describe("explicit module check (ADR 0110, 3.1)", () => {
  it("accepts a module in use and refuses one that is missing or lapsed", async () => {
    const both = await company(["inventory", "production"]);
    await expect(
      assertModuleInUse(both.organizationId, "production"),
    ).resolves.toBeUndefined();
    const only = await company(["inventory"]);
    await expect(
      assertModuleInUse(only.organizationId, "production"),
    ).rejects.toMatchObject({ code: "module_not_contracted" });

    await endModuleBehindTheCache(both.organizationId, "production");
    invalidateEntitlements(both.organizationId);
    await expect(
      assertModuleInUse(both.organizationId, "production"),
    ).rejects.toMatchObject({ code: "module_read_only" });
  });

  it("decides inside the transaction even when the process cache still says active", async () => {
    const actor = await company(["inventory", "production"]);
    expect(
      (await getEntitlements(actor.organizationId)).hasModule("production"),
    ).toBe(true);
    await endModuleBehindTheCache(actor.organizationId, "production");

    await expect(
      assertModuleInUse(actor.organizationId, "production"),
    ).resolves.toBeUndefined();

    const marker = `llave-${newId()}`;
    const attempt = forOrganization(actor.organizationId).$transaction(
      async (tx) => {
        await assertModuleInUseWithin(tx, actor.organizationId, "production");
        await tx.organizationSetting.create({
          data: {
            id: newId(),
            organizationId: actor.organizationId,
            key: marker,
            value: "x",
            updatedByUserId: actor.userId,
          },
        });
      },
      LOCKING_TRANSACTION,
    );
    await expect(attempt).rejects.toBeInstanceOf(ForbiddenError);
    await expect(attempt).rejects.toMatchObject({ code: "module_read_only" });
    expect(await storedValue(actor.organizationId, marker)).toBeNull();
  });

  it("sees a validity that ends while the transaction waits for a lock", async () => {
    const actor = await company(["inventory", "production"]);
    const ends = new Date(Date.now() + 1_500);
    await db.entitlement.updateMany({
      where: {
        organizationId: actor.organizationId,
        kind: "MODULE",
        key: "production",
      },
      data: { validFrom: new Date(Date.now() - 60_000), validUntil: ends },
    });
    invalidateEntitlements(actor.organizationId);
    await assertModuleInUse(actor.organizationId, "production");

    const marker = `llave-${newId()}`;
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    const holder = db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM organization WHERE id = ${actor.organizationId} FOR UPDATE`;
        await held;
      },
      { timeout: 20_000 },
    );
    await new Promise((resolve) => setTimeout(resolve, 100));
    const attempt = forOrganization(actor.organizationId).$transaction(
      async (tx) => {
        await shareOrganization(tx);
        await assertModuleInUseWithin(tx, actor.organizationId, "production");
        await tx.organizationSetting.create({
          data: {
            id: newId(),
            organizationId: actor.organizationId,
            key: marker,
            value: "x",
            updatedByUserId: actor.userId,
          },
        });
      },
      { ...LOCKING_TRANSACTION, timeout: 20_000 },
    );
    const outcome = attempt.then(
      () => "written",
      (error: unknown) => error,
    );
    await new Promise((resolve) =>
      setTimeout(resolve, Math.max(0, ends.getTime() - Date.now()) + 200),
    );
    release();
    await holder;
    expect(await outcome).toMatchObject({ code: "module_read_only" });
    expect(await storedValue(actor.organizationId, marker)).toBeNull();
  }, 30_000);
});

describe("effective setting (ADR 0110, 3.3 and 3.4)", () => {
  it("reads the default while the module of a stored setting is not in use, and keeps the stored value", async () => {
    const actor = await company(["inventory", "production"]);
    await storeSetting(
      actor.organizationId,
      actor.userId,
      MATERIALS_MODE.key,
      "issue",
    );
    const client = forOrganization(actor.organizationId);
    expect(await readSetting(client, MATERIALS_MODE)).toBe("issue");

    await endModuleBehindTheCache(actor.organizationId, "production");
    expect(await readSetting(client, MATERIALS_MODE)).toBe(
      MATERIALS_MODE.defaultValue,
    );
    expect(
      await client.$transaction((tx) => readSetting(tx, MATERIALS_MODE)),
    ).toBe(MATERIALS_MODE.defaultValue);
    expect(await storedValue(actor.organizationId, MATERIALS_MODE.key)).toBe(
      "issue",
    );
  });

  it("reads the module state once per transaction and never caches a plain client", async () => {
    const actor = await company(["inventory", "production"]);
    await storeSetting(
      actor.organizationId,
      actor.userId,
      MATERIALS_MODE.key,
      "issue",
    );
    const client = forOrganization(actor.organizationId);
    const seen = await client.$transaction(async (tx) => {
      const first = await readSetting(tx, MATERIALS_MODE);
      await endModuleBehindTheCache(actor.organizationId, "production");
      const second = await readSetting(tx, MATERIALS_MODE);
      return [first, second];
    }, LOCKING_TRANSACTION);
    expect(seen).toEqual(["issue", "issue"]);
    expect(await readSetting(client, MATERIALS_MODE)).toBe(
      MATERIALS_MODE.defaultValue,
    );
  });

  it("settings of the base module read as stored even with the plan lapsed", async () => {
    const actor = await company(["inventory"]);
    const picking = operationSettings.find(
      (definition) => definition.key === "inventory.picking.strategy",
    )!;
    await storeSetting(actor.organizationId, actor.userId, picking.key, "fifo");
    await endModuleBehindTheCache(actor.organizationId, "inventory");
    expect(
      await readSetting(forOrganization(actor.organizationId), picking),
    ).toBe("fifo");
  });

  it("lets a setting of an inactive module go back to its default, compared with the stored value", async () => {
    const actor = await company(["inventory", "production"]);
    await storeSetting(
      actor.organizationId,
      actor.userId,
      MATERIALS_MODE.key,
      "issue",
    );
    await endModuleBehindTheCache(actor.organizationId, "production");
    invalidateEntitlements(actor.organizationId);

    const views = await getOperationSettings(actor, operationSettings);
    const view = views.find((each) => each.key === MATERIALS_MODE.key);
    expect(view).toMatchObject({ value: "issue", moduleInactive: true });
    expect(
      views.some(
        (each) =>
          each.key === "production.release.short" && each.moduleInactive,
      ),
    ).toBe(false);

    const other = await updateOperationSetting(
      actor,
      operationSettings,
      MATERIALS_MODE.key,
      "issue",
    );
    expect(other.ok).toBe(false);

    const back = await updateOperationSetting(
      actor,
      operationSettings,
      MATERIALS_MODE.key,
      MATERIALS_MODE.defaultValue,
    );
    expect(back).toMatchObject({ ok: true });
    expect(back).not.toHaveProperty("repeated");
    expect(await storedValue(actor.organizationId, MATERIALS_MODE.key)).toBe(
      MATERIALS_MODE.defaultValue,
    );

    const again = await updateOperationSetting(
      actor,
      operationSettings,
      MATERIALS_MODE.key,
      MATERIALS_MODE.defaultValue,
    );
    expect(again).toMatchObject({ ok: true, repeated: true });

    await db.entitlement.updateMany({
      where: {
        organizationId: actor.organizationId,
        kind: "MODULE",
        key: "production",
      },
      data: { validUntil: null },
    });
    invalidateEntitlements(actor.organizationId);
    expect(
      await readSetting(forOrganization(actor.organizationId), MATERIALS_MODE),
    ).toBe(MATERIALS_MODE.defaultValue);
  });

  it("refuses inside its transaction a value other than the default when the cache still says active", async () => {
    const actor = await company(["inventory", "production"]);
    expect(
      (await getEntitlements(actor.organizationId)).hasModule("production"),
    ).toBe(true);
    await endModuleBehindTheCache(actor.organizationId, "production");
    const result = await updateOperationSetting(
      actor,
      operationSettings,
      MATERIALS_MODE.key,
      "issue",
    );
    expect(result.ok).toBe(false);
    expect(
      await storedValue(actor.organizationId, MATERIALS_MODE.key),
    ).toBeNull();
  });
});
