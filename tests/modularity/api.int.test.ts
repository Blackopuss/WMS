import { afterAll, afterEach, describe, expect, it } from "vitest";

import { apiRoutes } from "@/app/api/v1/_routes";
import { createApiKey, handleApiRequest } from "@/platform/api";
import { invalidateEntitlements } from "@/platform/entitlements";
import { db } from "@/server";

import { companyWith, grantModules, type Actor } from "../setup/modules";
import { purchasingJourney } from "./journeys";

afterEach(() => invalidateEntitlements());
afterAll(async () => {
  await db.job.deleteMany({});
  await db.$disconnect();
});

let ip = 0;

function call(path: string, token: string) {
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

const INVENTORY_ROUTES = [
  "/products",
  "/stock",
  "/movements",
  "/outbound-orders",
];
const CAPABILITIES = [
  "products.read",
  "stock.read",
  "movements.read",
  "outbound.read",
  "purchase_orders.read",
];

const INVENTORY_CAPABILITIES = CAPABILITIES.filter(
  (capability) => capability !== "purchase_orders.read",
);

async function tokenOf(
  actor: Actor,
  capabilities: readonly string[] = CAPABILITIES,
): Promise<string> {
  const key = await createApiKey(actor, {
    name: "Combinaciones",
    capabilities: [...capabilities],
  });
  if (!key.ok) throw new Error(JSON.stringify(key));
  return key.token;
}

async function tokenFromBeforeTheRule(actor: Actor): Promise<string> {
  const token = await tokenOf(actor, INVENTORY_CAPABILITIES);
  const changed = await db.apiKey.updateMany({
    where: { organizationId: actor.organizationId },
    data: { capabilities: CAPABILITIES },
  });
  expect(changed.count).toBe(1);
  return token;
}

describe("the public API in each combination", () => {
  it("with Inventario and Compras a key reads both", async () => {
    const actor = await companyWith(["inventory", "purchasing"]);
    await purchasingJourney(actor);
    const token = await tokenOf(actor);
    for (const route of [...INVENTORY_ROUTES, "/purchase-orders"]) {
      const response = await call(route, token);
      expect(response.status, route).toBe(200);
    }
    const response = await call("/purchase-orders", token);
    const orders = (await response.json()) as { items: unknown[] };
    expect(orders.items).toHaveLength(1);
  }, 120_000);

  it("with Inventario alone the routes of Compras answer that they do not exist, and never fail", async () => {
    const actor = await companyWith(["inventory"]);
    const token = await tokenFromBeforeTheRule(actor);
    for (const route of INVENTORY_ROUTES) {
      const response = await call(route, token);
      expect(response.status, route).toBe(200);
    }
    const response = await call("/purchase-orders", token);
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({
      error: { code: "not_found" },
    });
  }, 120_000);

  it("without a plan every route answers that it does not exist", async () => {
    const actor = await companyWith(["inventory"]);
    const token = await tokenFromBeforeTheRule(actor);
    await db.entitlement.deleteMany({
      where: { organizationId: actor.organizationId },
    });
    invalidateEntitlements();
    for (const route of [...INVENTORY_ROUTES, "/purchase-orders"]) {
      const response = await call(route, token);
      expect(response.status, route).toBe(404);
    }
  }, 120_000);
});

describe("capabilities of a key follow what the company contracted (D-02, corrected in MOD-B)", () => {
  const refused = (label: string) => ({
    ok: false,
    reason: "invalid",
    fieldErrors: {
      capabilities: `No puedes dar «${label}»: tu empresa no tiene ese módulo.`,
    },
  });

  it("a company with Inventario alone cannot give a key a capability of Compras, and no key is created", async () => {
    const actor = await companyWith(["inventory"]);
    const result = await createApiKey(actor, {
      name: "Compras sin contratar",
      capabilities: ["products.read", "purchase_orders.read"],
    });
    expect(result).toMatchObject(refused("Leer órdenes de compra"));
    expect(
      await createApiKey(actor, {
        name: "Recepciones sin contratar",
        capabilities: ["receipts.read"],
      }),
    ).toMatchObject(refused("Leer recepciones"));
    expect(
      await db.apiKey.count({
        where: { organizationId: actor.organizationId },
      }),
    ).toBe(0);
  }, 120_000);

  it("a company without a plan cannot create a key at all", async () => {
    const actor = await companyWith([]);
    for (const capability of CAPABILITIES) {
      const result = await createApiKey(actor, {
        name: "Sin plan",
        capabilities: [capability],
      });
      expect(result, capability).toMatchObject({
        ok: false,
        reason: "invalid",
        fieldErrors: {
          capabilities: expect.stringContaining(
            "tu empresa no tiene ese módulo",
          ),
        },
      });
    }
    expect(
      await db.apiKey.count({
        where: { organizationId: actor.organizationId },
      }),
    ).toBe(0);
  }, 120_000);

  it("«Ver costos» touches two modules and is still given with one of them", async () => {
    const actor = await companyWith(["inventory"]);
    const result = await createApiKey(actor, {
      name: "Costos",
      capabilities: ["products.read", "costs.read"],
    });
    expect(result.ok).toBe(true);
  }, 120_000);

  it("a module in read-only keeps its reading capabilities", async () => {
    const actor = await companyWith(["inventory", "purchasing"]);
    await purchasingJourney(actor);
    const removed = await grantModules(actor.organizationId, ["inventory"]);
    expect(removed.ok).toBe(true);
    const token = await tokenOf(actor);
    const response = await call("/purchase-orders", token);
    expect(response.status).toBe(200);
    const orders = (await response.json()) as { items: unknown[] };
    expect(orders.items).toHaveLength(1);
  }, 120_000);
});
