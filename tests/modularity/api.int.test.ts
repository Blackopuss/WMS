import { afterAll, afterEach, describe, expect, it } from "vitest";

import { apiRoutes } from "@/app/api/v1/_routes";
import { createApiKey, handleApiRequest } from "@/platform/api";
import { invalidateEntitlements } from "@/platform/entitlements";
import { db } from "@/server";

import { companyWith, type Actor } from "../setup/modules";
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

async function tokenOf(actor: Actor): Promise<string> {
  const key = await createApiKey(actor, {
    name: "Combinaciones",
    capabilities: CAPABILITIES,
  });
  if (!key.ok) throw new Error(JSON.stringify(key));
  return key.token;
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
    const token = await tokenOf(actor);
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
    const actor = await companyWith([]);
    const token = await tokenOf(actor);
    for (const route of [...INVENTORY_ROUTES, "/purchase-orders"]) {
      const response = await call(route, token);
      expect(response.status, route).toBe(404);
    }
  }, 120_000);
});
