import { newId } from "@/lib";
import * as analytics from "@/modules/analytics";
import * as inventory from "@/modules/inventory";
import * as production from "@/modules/production";
import * as purchasing from "@/modules/purchasing";
import * as quality from "@/modules/quality";
import * as warehouse from "@/modules/warehouse";
import { moduleRegistry } from "@/modules/registry";
import type { Role } from "@/platform/authorization";
import { provisionCompany } from "@/platform/billing";
import { createOrganization } from "@/platform/tenancy";
import { db } from "@/server";

export type Actor = { organizationId: string; userId: string };

export const MODULE_EXPORTS: Readonly<Record<string, Record<string, unknown>>> =
  { inventory, warehouse, analytics, purchasing, production, quality };

export const MODULE_IDS: readonly string[] = moduleRegistry.all.map(
  (contract) => contract.id,
);

export function validCombinations(): string[][] {
  const optional = moduleRegistry.all.filter((contract) => !contract.required);
  const combinations: string[][] = [];
  for (let mask = 0; mask < 1 << optional.length; mask += 1) {
    const chosen = new Set([moduleRegistry.base.id]);
    optional.forEach((contract, position) => {
      if (mask & (1 << position)) chosen.add(contract.id);
    });
    const closed = [...chosen].every((id) =>
      moduleRegistry
        .dependenciesOf(id)
        .every((dependency) => chosen.has(dependency.id)),
    );
    if (closed) {
      combinations.push(MODULE_IDS.filter((id) => chosen.has(id)));
    }
  }
  return combinations.sort(
    (a, b) => a.length - b.length || a.join().localeCompare(b.join()),
  );
}

export const labelOf = (modules: readonly string[]) =>
  modules.length === 0 ? "core only" : modules.join(" + ");

const stamp = Date.now();
let counter = 0;
let staff: Promise<string> | null = null;

export async function newUser(name = "Persona"): Promise<string> {
  counter += 1;
  const user = await db.user.create({
    data: {
      id: newId(),
      name: `${name} ${counter}`,
      email: `modularidad.${counter}.${stamp}@example.test`,
      emailVerified: true,
      twoFactorEnabled: true,
    },
  });
  return user.id;
}

export function staffUser(): Promise<string> {
  staff ??= (async () => {
    const userId = await newUser("Plataforma");
    await db.platformStaff.create({ data: { userId, role: "ADMIN" } });
    return userId;
  })();
  return staff;
}

export async function grantModules(
  organizationId: string,
  modules: readonly string[],
  options: Parameters<typeof provisionCompany>[4] = {},
) {
  return provisionCompany(
    moduleRegistry,
    await staffUser(),
    organizationId,
    {
      productLimit: 400,
      users: 40,
      facilities: 5,
      modules: [...modules],
      validUntil: null,
      reason: "Prueba de combinaciones de módulos",
    },
    options,
  );
}

export async function companyWith(modules: readonly string[]): Promise<Actor> {
  const owner = await newUser("Titular");
  const created = await createOrganization(owner, {
    name: `Empresa ${counter}`,
    timeZone: "",
  });
  if (!created.ok) throw new Error("company setup failed");
  if (modules.length > 0) {
    const result = await grantModules(created.organizationId, modules);
    if (!result.ok) throw new Error(JSON.stringify(result));
  }
  return { organizationId: created.organizationId, userId: owner };
}

export async function memberWith(
  organizationId: string,
  roles: readonly Role[],
  userId?: string,
): Promise<Actor> {
  const person = userId ?? (await newUser(roles.join("-") || "Sin rol"));
  const membership = await db.membership.create({
    data: { id: newId(), organizationId, userId: person, status: "ACTIVE" },
  });
  for (const role of roles) {
    await db.membershipRole.create({
      data: { id: newId(), organizationId, membershipId: membership.id, role },
    });
  }
  return { organizationId, userId: person };
}

const NOT_CONTRACTED = "module_not_contracted";
const PATIENCE_MS = 5_000;

async function refusesForTheModule(
  call: (...args: unknown[]) => unknown,
  actor: Actor,
): Promise<boolean> {
  try {
    const result = call(actor, {});
    if (!(result instanceof Promise)) return false;
    result.catch(() => undefined);
    await Promise.race([
      result,
      new Promise((resolve) => setTimeout(resolve, PATIENCE_MS)),
    ]);
    return false;
  } catch (error) {
    return (error as { code?: unknown } | null)?.code === NOT_CONTRACTED;
  }
}

export async function guardedServices(
  moduleId: string,
  actor: Actor,
): Promise<string[]> {
  const guarded: string[] = [];
  for (const [name, value] of Object.entries(MODULE_EXPORTS[moduleId] ?? {})) {
    if (typeof value !== "function") continue;
    const call = value as (...args: unknown[]) => unknown;
    if (await refusesForTheModule(call, actor)) guarded.push(name);
  }
  return guarded.sort();
}
