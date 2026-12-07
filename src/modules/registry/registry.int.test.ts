import { describe, expect, it } from "vitest";

import { NAV_ITEMS } from "@/components/app-shell/nav";
import { PERMISSIONS } from "@/platform/authorization";

import { moduleRegistry } from "./index";

describe("installed modules", () => {
  it("starts with the six modules of MOD-C1", () => {
    expect(moduleRegistry.all.map((m) => m.id).sort()).toEqual([
      "analytics",
      "inventory",
      "production",
      "purchasing",
      "quality",
      "warehouse",
    ]);
  });

  it("Calidad needs only Inventario and Producción has no dependents (MOD-C1, ADR 0110)", () => {
    expect(moduleRegistry.dependenciesOf("quality").map((m) => m.id)).toEqual([
      "inventory",
    ]);
    expect(moduleRegistry.dependentsOf("production").map((m) => m.id)).toEqual(
      [],
    );
    for (const id of ["warehouse", "analytics", "production", "quality"]) {
      expect(moduleRegistry.get(id).availability, id).toBe("available");
      expect(moduleRegistry.get(id).permissions.length, id).toBeGreaterThan(0);
    }
  });

  it("Inventario is the base and the six modules can be contracted", () => {
    expect(moduleRegistry.base.id).toBe("inventory");
    expect(moduleRegistry.available.map((m) => m.id).sort()).toEqual([
      "analytics",
      "inventory",
      "production",
      "purchasing",
      "quality",
      "warehouse",
    ]);
  });

  it("Compras needs Inventario; removing it would break it", () => {
    expect(
      moduleRegistry.dependenciesOf("purchasing").map((m) => m.id),
    ).toEqual(["inventory"]);
    expect(
      moduleRegistry
        .dependentsOf("inventory")
        .filter((m) => m.availability === "available")
        .map((m) => m.id)
        .sort(),
    ).toEqual([
      "analytics",
      "production",
      "purchasing",
      "quality",
      "warehouse",
    ]);
  });

  it("every business permission of the catalog belongs to exactly one module", () => {
    for (const permission of PERMISSIONS) {
      const owner = moduleRegistry.moduleOfPermission(permission);
      if (permission.startsWith("platform.")) {
        expect(owner, permission).toBeNull();
      } else {
        expect(owner?.id, permission).toBe(permission.split(".")[0]);
      }
    }
    const owned = moduleRegistry.all.flatMap((m) => m.permissions);
    expect(owned.length).toBe(
      PERMISSIONS.filter((p) => !p.startsWith("platform.")).length,
    );
  });

  it("every menu section names a registered module", () => {
    for (const item of NAV_ITEMS) {
      if (item.module !== null) {
        expect(moduleRegistry.has(item.module), item.href).toBe(true);
      }
    }
  });

  it("the base declares the product quota", () => {
    expect(moduleRegistry.base.limits.map((l) => l.key)).toEqual([
      "active_products",
    ]);
  });
});
