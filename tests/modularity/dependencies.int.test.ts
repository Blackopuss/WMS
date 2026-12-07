import { afterAll, afterEach, describe, expect, it } from "vitest";

import { apiRoutes } from "@/app/api/v1/_routes";
import { newId } from "@/lib";
import {
  createOutboundOrder,
  getStockTotals,
  registerEntry,
} from "@/modules/inventory";
import { listProductionOrders } from "@/modules/production";
import {
  addOrderLine,
  createPurchaseOrder,
  listPurchaseOrders,
  receivePurchaseOrder,
  submitPurchaseOrder,
} from "@/modules/purchasing";
import { createDefect, listDefects } from "@/modules/quality";
import { moduleRegistry } from "@/modules/registry";
import { createApiKey, handleApiRequest } from "@/platform/api";
import {
  can,
  loadSubject,
  PERMISSIONS,
  type Permission,
} from "@/platform/authorization";
import {
  activateModule,
  assertModulePermission,
  createModuleRegistry,
  deactivateModule,
  defineModule,
  entitles,
  getCompanyPlan,
  getPlanOverview,
  provisionCompany,
  type ModuleContract,
} from "@/platform/billing";
import { createProduct } from "@/platform/catalog";
import { createSupplier } from "@/platform/contacts";
import {
  declareModuleDependencies,
  getEntitlements,
  invalidateEntitlements,
  setEntitlementClock,
} from "@/platform/entitlements";
import { organizationsWithModule } from "@/platform/jobs";
import { getDefaultLocation } from "@/platform/locations";
import { db } from "@/server";

import { installedContracts } from "../setup/installed-modules";
import { legacyGraph, underLegacyGraph } from "../setup/legacy-graph";
import {
  companyWith,
  memberWith,
  staffUser,
  type Actor,
} from "../setup/modules";
import { expectBalanced, purchasingJourney, rowsOfModules } from "./journeys";

afterEach(() => invalidateEntitlements());
afterAll(async () => {
  await db.job.deleteMany({});
  await db.$disconnect();
});

const DAY = 24 * 60 * 60 * 1000;
const tomorrow = () => new Date(Date.now() + DAY);
const inThreeDays = () => Date.now() + 3 * DAY;

function done<T extends { ok: boolean }>(result: T): Extract<T, { ok: true }> {
  if (!result.ok) throw new Error(JSON.stringify(result));
  return result as Extract<T, { ok: true }>;
}

async function afterTheEnd<T>(run: () => Promise<T>): Promise<T> {
  const restore = setEntitlementClock(inThreeDays);
  invalidateEntitlements();
  try {
    return await run();
  } finally {
    restore();
    invalidateEntitlements();
  }
}

async function statesOf(organizationId: string) {
  const entitlements = await getEntitlements(organizationId);
  return Object.fromEntries(
    moduleRegistry.all.map((contract) => [
      contract.id,
      entitlements.moduleState(contract.id),
    ]),
  );
}

async function endsTomorrow(organizationId: string, moduleId: string) {
  done(
    await activateModule(moduleRegistry, {
      organizationId,
      moduleId,
      actorUserId: await staffUser(),
      validUntil: tomorrow(),
    }),
  );
}

async function renew(organizationId: string, moduleId: string) {
  done(
    await activateModule(moduleRegistry, {
      organizationId,
      moduleId,
      actorUserId: await staffUser(),
      validUntil: null,
    }),
  );
}

async function grant(organizationId: string, key: string, until?: Date) {
  await db.entitlement.create({
    data: {
      id: newId(),
      organizationId,
      kind: "MODULE",
      key,
      validFrom: new Date(Date.now() - DAY),
      validUntil: until ?? null,
    },
  });
  invalidateEntitlements();
}

const rejectsWith = (code: string) => ({ code });

let ip = 0;
function callApi(path: string, token: string) {
  ip += 1;
  return handleApiRequest(
    new Request(`http://localhost/api/v1${path}`, {
      method: "GET",
      headers: {
        "x-forwarded-for": `198.51.100.${(ip % 250) + 1}`,
        authorization: `Bearer ${token}`,
      },
    }),
    apiRoutes,
  );
}

describe("the setup of the tests declares the same modules as the application", () => {
  it("same modules, same dependencies", () => {
    const declared = createModuleRegistry(installedContracts);
    expect(declared.all.map((contract) => contract.id).sort()).toEqual(
      moduleRegistry.all.map((contract) => contract.id).sort(),
    );
    for (const contract of moduleRegistry.all) {
      expect(
        declared.dependenciesOf(contract.id).map((each) => each.id),
        contract.id,
      ).toEqual(
        moduleRegistry.dependenciesOf(contract.id).map((each) => each.id),
      );
    }
  });
});

describe("Producción ends and Calidad, which depends only on Inventario since MOD-C1, keeps operating", () => {
  it("Calidad stays active, writes, decides and runs its rounds while Producción reads only", async () => {
    const actor = await companyWith(["inventory", "production", "quality"]);
    const inspector = await memberWith(actor.organizationId, [
      "quality_inspector",
    ]);
    await endsTomorrow(actor.organizationId, "production");
    await afterTheEnd(async () => {
      const entitlements = await getEntitlements(actor.organizationId);
      expect(await statesOf(actor.organizationId)).toMatchObject({
        inventory: "active",
        production: "read_only",
        quality: "active",
      });
      expect(entitlements.waitingFor("quality")).toEqual([]);
      done(await createDefect(actor, { name: "Golpe" }));
      const subject = await loadSubject(
        inspector.organizationId,
        inspector.userId,
      );
      expect(can(subject, "quality.inspection.decide")).toBe(true);
      await expect(
        assertModulePermission(
          inspector.organizationId,
          inspector.userId,
          "quality.inspection.decide",
        ),
      ).resolves.toBeUndefined();
      const later = new Date(inThreeDays());
      expect(await organizationsWithModule("quality", later)).toContain(
        actor.organizationId,
      );
      expect(await organizationsWithModule("production", later)).not.toContain(
        actor.organizationId,
      );
      const staff = await staffUser();
      const company = await getCompanyPlan(staff, actor.organizationId);
      expect([...company!.modules].sort()).toEqual(["inventory", "quality"]);
      const asItIs = await provisionCompany(
        moduleRegistry,
        staff,
        actor.organizationId,
        {
          productLimit: 400,
          users: 40,
          facilities: 5,
          modules: company!.modules,
          validUntil: null,
          reason: "Calidad sin Producción",
        },
      );
      expect(asItIs).toMatchObject({ ok: true });
    });
    expect((await listDefects(actor)).inUse).toHaveLength(1);
  }, 120_000);

  it("a right of Calidad operates in a company that never contracted Producción", async () => {
    const actor = await companyWith(["inventory"]);
    await grant(actor.organizationId, "quality");
    const entitlements = await getEntitlements(actor.organizationId);
    expect(entitlements.moduleState("quality")).toBe("active");
    expect(entitlements.waitingFor("quality")).toEqual([]);
    done(await createDefect(actor, { name: "Rayón" }));
    expect(await organizationsWithModule("quality")).toContain(
      actor.organizationId,
    );
  }, 120_000);
});

describe("a dependency that is not the base ends (test graph of MOD-B: Calidad depending on Producción)", () => {
  underLegacyGraph();
  let actor: Actor;
  let inspector: Actor;
  let rowsBefore: Record<string, number>;
  let defectsBefore = 0;

  it("while both are in force Calidad works in full", async () => {
    actor = await companyWith(["inventory", "production", "quality"]);
    inspector = await memberWith(actor.organizationId, ["quality_inspector"]);
    await endsTomorrow(actor.organizationId, "production");
    expect(await statesOf(actor.organizationId)).toMatchObject({
      inventory: "active",
      production: "active",
      quality: "active",
    });
    done(await createDefect(actor, { name: "Rayón" }));
    const subject = await loadSubject(
      inspector.organizationId,
      inspector.userId,
    );
    expect(can(subject, "quality.inspection.decide")).toBe(true);
    await expect(
      assertModulePermission(
        inspector.organizationId,
        inspector.userId,
        "quality.inspection.decide",
      ),
    ).resolves.toBeUndefined();
    expect(await organizationsWithModule("quality")).toContain(
      actor.organizationId,
    );
    rowsBefore = await rowsOfModules(actor.organizationId);
    defectsBefore = (await listDefects(actor)).inUse.length;
    expect(defectsBefore).toBe(1);
  }, 120_000);

  it("once Producción ends, Calidad stops operating in the services, the permissions and the rounds, and its data stays", async () => {
    await afterTheEnd(async () => {
      const entitlements = await getEntitlements(actor.organizationId);
      expect(await statesOf(actor.organizationId)).toMatchObject({
        inventory: "active",
        production: "read_only",
        quality: "read_only",
      });
      expect(entitlements.waitingFor("quality")).toEqual(["production"]);
      expect(entitlements.waitingFor("production")).toEqual([]);

      await expect(
        createDefect(actor, { name: "Golpe" }),
      ).rejects.toMatchObject(rejectsWith("module_read_only"));
      expect((await listDefects(actor)).inUse).toHaveLength(defectsBefore);
      await expect(listProductionOrders(actor)).resolves.toBeDefined();

      const subject = await loadSubject(
        inspector.organizationId,
        inspector.userId,
      );
      expect(can(subject, "quality.inspection.decide")).toBe(false);
      expect(can(subject, "quality.inspection.read")).toBe(true);
      expect(can(subject, "inventory.stock.read")).toBe(false);
      await expect(
        assertModulePermission(
          inspector.organizationId,
          inspector.userId,
          "quality.inspection.decide",
        ),
      ).rejects.toMatchObject(rejectsWith("permission_denied"));
      const owner = await loadSubject(actor.organizationId, actor.userId);
      for (const permission of PERMISSIONS.filter((each) =>
        each.startsWith("quality."),
      )) {
        const writes = !/\.(read|export)$/.test(permission);
        expect(
          can(owner, permission) && entitles(entitlements, permission),
          permission,
        ).toBe(!writes);
      }

      const later = new Date(inThreeDays());
      expect(await organizationsWithModule("quality", later)).not.toContain(
        actor.organizationId,
      );
      expect(await organizationsWithModule("production", later)).not.toContain(
        actor.organizationId,
      );
      expect(await organizationsWithModule("inventory", later)).toContain(
        actor.organizationId,
      );

      const plan = await getPlanOverview(moduleRegistry, actor.organizationId);
      expect(plan.modules.find((each) => each.id === "quality")).toMatchObject({
        state: "read_only",
        waitingFor: ["Producción"],
      });
      expect(plan.status).toBe("active");

      expect(await rowsOfModules(actor.organizationId)).toEqual(rowsBefore);
    });
  }, 120_000);

  it("Inventario, which does not depend on them, keeps operating", async () => {
    await afterTheEnd(async () => {
      const general = (await getDefaultLocation(actor))!;
      const { productId } = done(
        await createProduct(actor, {
          sku: `DEP-${newId().slice(-8)}`,
          name: "Pieza",
        }),
      );
      done(
        await registerEntry(actor, {
          productId,
          locationId: general.id,
          quantity: "7",
        }),
      );
      expect((await getStockTotals(actor, [productId]))[productId]).toBe("7");
    });
    await expectBalanced(actor.organizationId);
  }, 120_000);

  it("the console still sees Calidad as contracted: saving the plan as it is asks for Producción, and taking Calidad away warns of its open work", async () => {
    await afterTheEnd(async () => {
      const staff = await staffUser();
      const company = await getCompanyPlan(staff, actor.organizationId);
      expect([...company!.modules].sort()).toEqual(["inventory", "quality"]);
      const plan = {
        productLimit: 400,
        users: 40,
        facilities: 5,
        validUntil: null,
        reason: "Prueba de un módulo que espera a su dependencia",
      };
      const asked: string[] = [];
      const openWork = async (moduleId: string) => {
        asked.push(moduleId);
        return moduleId === "quality" ? ["1 verificación abierta"] : [];
      };
      const asItIs = await provisionCompany(
        legacyGraph(),
        staff,
        actor.organizationId,
        { ...plan, modules: company!.modules },
        { openWork },
      );
      expect(asItIs).toMatchObject({
        ok: false,
        fieldErrors: { modules: "Calidad necesita Producción." },
      });
      const without = await provisionCompany(
        legacyGraph(),
        staff,
        actor.organizationId,
        { ...plan, modules: ["inventory"] },
        { openWork },
      );
      expect(without.ok).toBe(false);
      expect(asked).toContain("quality");
      expect(JSON.stringify(without)).toContain("1 verificación abierta");
    });
    const quality = await db.entitlement.findFirstOrThrow({
      where: {
        organizationId: actor.organizationId,
        kind: "MODULE",
        key: "quality",
      },
    });
    expect(quality.validUntil).toBeNull();
  }, 120_000);

  it("renewing Producción gives Calidad back without touching Calidad", async () => {
    const quality = () =>
      db.entitlement.findFirstOrThrow({
        where: {
          organizationId: actor.organizationId,
          kind: "MODULE",
          key: "quality",
        },
      });
    const before = await quality();
    await renew(actor.organizationId, "production");
    expect(await quality()).toEqual(before);
    await afterTheEnd(async () => {
      expect(await statesOf(actor.organizationId)).toMatchObject({
        production: "active",
        quality: "active",
      });
      const entitlements = await getEntitlements(actor.organizationId);
      expect(entitlements.waitingFor("quality")).toEqual([]);
      done(await createDefect(actor, { name: "Golpe" }));
      const subject = await loadSubject(
        inspector.organizationId,
        inspector.userId,
      );
      expect(can(subject, "quality.inspection.decide")).toBe(true);
      expect(
        await organizationsWithModule("quality", new Date(inThreeDays())),
      ).toContain(actor.organizationId);
    });
    expect((await listDefects(actor)).inUse).toHaveLength(defectsBefore + 1);
  }, 120_000);
});

describe("the base ends and everything that depends on it follows, directly or not", () => {
  it("Inventario ended: Compras, Producción and Calidad read and do not write; a key of the API still reads", async () => {
    const actor = await companyWith([
      "inventory",
      "purchasing",
      "production",
      "quality",
    ]);
    await purchasingJourney(actor);
    const key = done(
      await createApiKey(actor, {
        name: "Lectura",
        capabilities: ["products.read", "purchase_orders.read"],
      }),
    );
    const { supplierId } = done(
      await createSupplier(actor, { name: `Proveedor ${newId().slice(-6)}` }),
    );
    const open = done(await createPurchaseOrder(actor, { supplierId }));
    const { productId } = done(
      await createProduct(actor, {
        sku: `DEP-${newId().slice(-8)}`,
        name: "Insumo",
      }),
    );
    done(
      await addOrderLine(actor, open.orderId, {
        productId,
        capture: "base",
        quantity: "4",
      }),
    );
    done(await submitPurchaseOrder(actor, open.orderId));
    const rowsBefore = await rowsOfModules(actor.organizationId);
    await endsTomorrow(actor.organizationId, "inventory");

    await afterTheEnd(async () => {
      const entitlements = await getEntitlements(actor.organizationId);
      expect(await statesOf(actor.organizationId)).toEqual({
        inventory: "read_only",
        warehouse: "none",
        analytics: "none",
        purchasing: "read_only",
        production: "read_only",
        quality: "read_only",
      });
      expect(entitlements.waitingFor("purchasing")).toEqual(["inventory"]);
      expect(entitlements.waitingFor("production")).toEqual(["inventory"]);
      expect(entitlements.waitingFor("quality")).toEqual(["inventory"]);
      expect(entitlements.modules.size).toBe(0);

      await expect(
        receivePurchaseOrder(actor, open.orderId, { idempotencyKey: newId() }),
      ).rejects.toMatchObject(rejectsWith("module_read_only"));
      await expect(
        createPurchaseOrder(actor, { supplierId }),
      ).rejects.toMatchObject(rejectsWith("module_read_only"));
      await expect(
        createOutboundOrder(actor, { recipient: "Cliente" }),
      ).rejects.toMatchObject(rejectsWith("module_read_only"));
      await expect(
        createDefect(actor, { name: "Rayón" }),
      ).rejects.toMatchObject(rejectsWith("module_read_only"));
      expect((await listPurchaseOrders(actor)).items.length).toBe(2);

      for (const route of ["/products", "/purchase-orders"]) {
        const response = await callApi(route, key.token);
        expect(response.status, route).toBe(200);
      }
      expect(await rowsOfModules(actor.organizationId)).toEqual(rowsBefore);
      for (const moduleId of ["inventory", "purchasing", "quality"]) {
        expect(
          await organizationsWithModule(moduleId, new Date(inThreeDays())),
          moduleId,
        ).not.toContain(actor.organizationId);
      }
    });

    await renew(actor.organizationId, "inventory");
    await afterTheEnd(async () => {
      expect(await statesOf(actor.organizationId)).toEqual({
        inventory: "active",
        warehouse: "none",
        analytics: "none",
        purchasing: "active",
        production: "active",
        quality: "active",
      });
      const received = done(
        await receivePurchaseOrder(actor, open.orderId, {
          idempotencyKey: newId(),
        }),
      );
      expect(received.ok).toBe(true);
    });
    await expectBalanced(actor.organizationId);
  }, 180_000);
});

describe("a right whose dependency was never contracted (test graph of MOD-B)", () => {
  underLegacyGraph();

  it("a right whose dependency was never contracted does not operate", async () => {
    const actor = await companyWith(["inventory"]);
    await grant(actor.organizationId, "quality");
    const entitlements = await getEntitlements(actor.organizationId);
    expect(entitlements.moduleState("quality")).toBe("read_only");
    expect(entitlements.waitingFor("quality")).toEqual(["production"]);
    await expect(createDefect(actor, { name: "Rayón" })).rejects.toMatchObject(
      rejectsWith("module_read_only"),
    );
    expect(await organizationsWithModule("quality")).not.toContain(
      actor.organizationId,
    );
  }, 120_000);
});

describe("two companies with different validity at the same time (test graph of MOD-B)", () => {
  underLegacyGraph();

  it("the dependency that ended in one company changes nothing in the other, also for a person who works in both", async () => {
    const [ending, steady] = await Promise.all([
      companyWith(["inventory", "production", "quality"]),
      companyWith(["inventory", "production", "quality"]),
    ]);
    const inBoth = await memberWith(ending.organizationId, [
      "quality_inspector",
    ]);
    await memberWith(
      steady.organizationId,
      ["quality_inspector"],
      inBoth.userId,
    );
    await endsTomorrow(ending.organizationId, "production");

    await afterTheEnd(async () => {
      const [endingStates, steadyStates] = await Promise.all([
        statesOf(ending.organizationId),
        statesOf(steady.organizationId),
      ]);
      expect(endingStates).toMatchObject({
        production: "read_only",
        quality: "read_only",
      });
      expect(steadyStates).toMatchObject({
        production: "active",
        quality: "active",
      });

      const permission: Permission = "quality.inspection.decide";
      const [refused, allowed] = await Promise.allSettled([
        assertModulePermission(
          ending.organizationId,
          inBoth.userId,
          permission,
        ),
        assertModulePermission(
          steady.organizationId,
          inBoth.userId,
          permission,
        ),
      ]);
      expect(refused.status).toBe("rejected");
      expect(allowed.status).toBe("fulfilled");

      const [blocked, created] = await Promise.allSettled([
        createDefect(ending, { name: "Rayón" }),
        createDefect(steady, { name: "Rayón" }),
      ]);
      expect(blocked).toMatchObject({
        status: "rejected",
        reason: rejectsWith("module_read_only"),
      });
      expect(created).toMatchObject({
        status: "fulfilled",
        value: { ok: true },
      });

      const later = new Date(inThreeDays());
      const withQuality = await organizationsWithModule("quality", later);
      expect(withQuality).toContain(steady.organizationId);
      expect(withQuality).not.toContain(ending.organizationId);
    });
    expect((await listDefects(ending)).inUse).toHaveLength(0);
    expect((await listDefects(steady)).inUse).toHaveLength(1);
  }, 180_000);
});

const ownedBy = (id: string) =>
  PERMISSIONS.filter((permission) => permission.startsWith(`${id}.`));

const planned = (
  id: string,
  name: string,
  integratesWith: string[],
): ModuleContract =>
  defineModule({
    id,
    name,
    version: "0.1.0",
    availability: ownedBy(id).length > 0 ? "available" : "unavailable",
    required: id === "inventory",
    dependsOn: id === "inventory" ? [] : ["inventory"],
    integratesWith,
    uses: [],
    permissions: ownedBy(id),
    limits: [],
  });

const targetRegistry = () =>
  createModuleRegistry([
    planned("inventory", "Inventario", ["production"]),
    planned("warehouse", "Almacén avanzado", [
      "purchasing",
      "production",
      "quality",
    ]),
    planned("analytics", "Analítica", []),
    planned("purchasing", "Compras", ["warehouse", "quality"]),
    planned("production", "Producción", ["warehouse", "quality"]),
    planned("quality", "Calidad", ["production", "purchasing", "warehouse"]),
  ]);

describe("the approved graph of six modules, declared with contracts of the test", () => {
  it("is accepted by the registry and gives the 32 combinations of the documentation", () => {
    const target = targetRegistry();
    const optional = target.all.filter((contract) => !contract.required);
    let combinations = 0;
    for (let mask = 0; mask < 1 << optional.length; mask += 1) {
      const chosen = new Set([target.base.id]);
      optional.forEach((contract, position) => {
        if (mask & (1 << position)) chosen.add(contract.id);
      });
      const closed = [...chosen].every((id) =>
        target.dependenciesOf(id).every((each) => chosen.has(each.id)),
      );
      if (closed) combinations += 1;
    }
    expect(combinations).toBe(32);
    expect(target.dependenciesOf("quality").map((each) => each.id)).toEqual([
      "inventory",
    ]);
    expect(
      target
        .integrationsOf("quality")
        .map((each) => each.id)
        .sort(),
    ).toEqual(["production", "purchasing", "warehouse"]);
    for (const contract of target.all) {
      expect(target.conflictsOf(contract.id), contract.id).toEqual([]);
    }
  });

  it("is the graph the application declares since MOD-C1", () => {
    const target = targetRegistry();
    const ids = (list: readonly { id: string }[]) =>
      list.map((each) => each.id).sort();
    expect(ids(moduleRegistry.all)).toEqual(ids(target.all));
    for (const contract of target.all) {
      expect(
        ids(moduleRegistry.dependenciesOf(contract.id)),
        contract.id,
      ).toEqual(ids(target.dependenciesOf(contract.id)));
      expect(
        ids(moduleRegistry.integrationsOf(contract.id)),
        contract.id,
      ).toEqual(ids(target.integrationsOf(contract.id)));
      expect(moduleRegistry.conflictsOf(contract.id), contract.id).toEqual([]);
    }
  });

  it("with that graph Calidad operates without Producción, and everything follows Inventario when it ends", async () => {
    const actor = await companyWith(["inventory"]);
    for (const key of ["quality", "warehouse", "analytics", "purchasing"]) {
      await grant(actor.organizationId, key);
    }
    const restore = declareModuleDependencies(targetRegistry());
    try {
      invalidateEntitlements();
      const entitlements = await getEntitlements(actor.organizationId);
      for (const key of [
        "inventory",
        "quality",
        "warehouse",
        "analytics",
        "purchasing",
      ]) {
        expect(entitlements.moduleState(key), key).toBe("active");
      }
      expect(entitlements.moduleState("production")).toBe("none");
      done(await createDefect(actor, { name: "Rayón" }));

      await db.entitlement.updateMany({
        where: {
          organizationId: actor.organizationId,
          kind: "MODULE",
          key: "inventory",
        },
        data: {
          validFrom: new Date(Date.now() - 2 * DAY),
          validUntil: new Date(Date.now() - 1000),
        },
      });
      invalidateEntitlements();
      const ended = await getEntitlements(actor.organizationId);
      for (const key of ["quality", "warehouse", "analytics", "purchasing"]) {
        expect(ended.moduleState(key), key).toBe("read_only");
        expect(ended.waitingFor(key), key).toEqual(["inventory"]);
      }
      await expect(
        createDefect(actor, { name: "Golpe" }),
      ).rejects.toMatchObject(rejectsWith("module_read_only"));
      expect((await listDefects(actor)).inUse).toHaveLength(1);
    } finally {
      restore();
      invalidateEntitlements();
    }
    const entitlements = await getEntitlements(actor.organizationId);
    expect(entitlements.waitingFor("quality")).toEqual(["inventory"]);
  }, 120_000);
});

describe("incompatible modules", () => {
  const withConflict = () => {
    const byId = (id: string) =>
      installedContracts.find((contract) => contract.id === id)!;
    const [inventory, purchasing, production] = [
      byId("inventory"),
      byId("purchasing"),
      byId("production"),
    ];
    return createModuleRegistry([
      inventory,
      defineModule({
        ...purchasing,
        integratesWith: [],
        conflictsWith: ["production"],
      }),
      defineModule({
        ...production,
        integratesWith: [],
        conflictsWith: ["purchasing"],
      }),
    ]);
  };
  const change = async (organizationId: string, moduleId: string) => ({
    organizationId,
    moduleId,
    actorUserId: await staffUser(),
  });

  it("activating one while the other is active is refused and writes nothing", async () => {
    const registry = withConflict();
    const actor = await companyWith(["inventory", "purchasing"]);
    const result = await activateModule(
      registry,
      await change(actor.organizationId, "production"),
    );
    expect(result).toMatchObject({
      ok: false,
      reason: "conflicting_modules",
      modules: ["Compras"],
    });
    expect((await statesOf(actor.organizationId)).production).toBe("none");

    done(
      await deactivateModule(
        registry,
        await change(actor.organizationId, "purchasing"),
      ),
    );
    done(
      await activateModule(
        registry,
        await change(actor.organizationId, "production"),
      ),
    );
    expect(await statesOf(actor.organizationId)).toMatchObject({
      purchasing: "read_only",
      production: "active",
    });
  }, 120_000);

  it("a plan with both is refused, and two activations at once leave only one", async () => {
    const registry = withConflict();
    const actor = await companyWith(["inventory"]);
    const plan = await provisionCompany(
      registry,
      await staffUser(),
      actor.organizationId,
      {
        productLimit: 400,
        users: 40,
        facilities: 5,
        modules: ["inventory", "purchasing", "production"],
        validUntil: null,
        reason: "Prueba de módulos incompatibles",
      },
    );
    expect(plan.ok).toBe(false);
    expect(JSON.stringify(plan)).toContain("no se puede contratar junto con");
    expect(await statesOf(actor.organizationId)).toMatchObject({
      purchasing: "none",
      production: "none",
    });

    const results = await Promise.all([
      activateModule(
        registry,
        await change(actor.organizationId, "purchasing"),
      ),
      activateModule(
        registry,
        await change(actor.organizationId, "production"),
      ),
    ]);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results.find((result) => !result.ok)).toMatchObject({
      reason: "conflicting_modules",
    });
    const states = await statesOf(actor.organizationId);
    expect(
      [states.purchasing, states.production].filter(
        (state) => state === "active",
      ),
    ).toHaveLength(1);
  }, 120_000);
});
