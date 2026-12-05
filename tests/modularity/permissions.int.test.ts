import { afterAll, afterEach, describe, expect, it } from "vitest";

import {
  OWNER_PERMISSIONS,
  PERMISSIONS,
  ROLES,
  ROLE_MODULE,
  ROLE_PERMISSIONS,
  can,
  loadSubject,
  type Permission,
  type Role,
} from "@/platform/authorization";
import {
  assertModulePermission,
  entitles,
  moduleOfPermission,
} from "@/platform/billing";
import {
  getEntitlements,
  invalidateEntitlements,
} from "@/platform/entitlements";
import { db } from "@/server";

import {
  companyWith,
  labelOf,
  memberWith,
  validCombinations,
} from "../setup/modules";

afterEach(() => invalidateEntitlements());
afterAll(() => db.$disconnect());

function expectedFor(
  role: Role,
  permission: Permission,
  modules: readonly string[],
): boolean {
  const tied = ROLE_MODULE[role];
  if (tied !== undefined && !modules.includes(tied)) return false;
  if (!ROLE_PERMISSIONS[role].includes(permission)) return false;
  const owner = moduleOfPermission(permission);
  return owner === null || modules.includes(owner);
}

describe("what each role may do in each combination of modules", () => {
  for (const modules of [[] as string[], ...validCombinations()]) {
    it(`${labelOf(modules)}: a role gets its permissions of the contracted modules and nothing else`, async () => {
      const owner = await companyWith(modules);
      const entitlements = await getEntitlements(owner.organizationId);
      const wrong: string[] = [];
      for (const role of ROLES) {
        const person = await memberWith(owner.organizationId, [role]);
        const subject = await loadSubject(person.organizationId, person.userId);
        for (const permission of PERMISSIONS) {
          const allowed =
            can(subject, permission) && entitles(entitlements, permission);
          if (allowed !== expectedFor(role, permission, modules)) {
            wrong.push(`${role} ${permission} ${allowed}`);
          }
        }
      }
      expect(wrong).toEqual([]);
    }, 120_000);
  }

  it("the titular is stopped by the module, never by the role", async () => {
    const owner = await companyWith(["inventory"]);
    const entitlements = await getEntitlements(owner.organizationId);
    const subject = await loadSubject(owner.organizationId, owner.userId);
    for (const permission of PERMISSIONS) {
      const moduleId = moduleOfPermission(permission);
      expect(can(subject, permission), permission).toBe(
        OWNER_PERMISSIONS.includes(permission),
      );
      if (moduleId !== null) {
        expect(OWNER_PERMISSIONS, permission).toContain(permission);
      }
      expect(entitles(entitlements, permission), permission).toBe(
        moduleId === null || moduleId === "inventory",
      );
    }
  });

  it("the service guard agrees with the table, for a member of two companies", async () => {
    const full = await companyWith(validCombinations().at(-1)!);
    const base = await companyWith(["inventory"]);
    const inFull = await memberWith(full.organizationId, ["administrator"]);
    const inBase = await memberWith(
      base.organizationId,
      ["administrator"],
      inFull.userId,
    );
    const sample: Permission[] = [
      "inventory.product.read",
      "purchasing.order.read",
      "production.order.read",
      "quality.plan.read",
    ];
    for (const permission of sample) {
      await expect(
        assertModulePermission(
          inFull.organizationId,
          inFull.userId,
          permission,
        ),
      ).resolves.toBeUndefined();
    }
    await expect(
      assertModulePermission(
        inBase.organizationId,
        inBase.userId,
        "inventory.product.read",
      ),
    ).resolves.toBeUndefined();
    for (const permission of sample.slice(1)) {
      await expect(
        assertModulePermission(
          inBase.organizationId,
          inBase.userId,
          permission,
        ),
      ).rejects.toMatchObject({ code: "module_not_contracted" });
    }
  });
});
