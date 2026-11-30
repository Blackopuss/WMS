import "server-only";

import { z } from "zod";

import { newId } from "@/lib";
import { recordAuditEvent, recordPlatformEvent } from "@/platform/audit";
import { type StepUpField } from "@/platform/auth";
import {
  FILE_STORAGE_DEFAULT_GB,
  FILE_STORAGE_LIMIT_KEY,
  FILE_STORAGE_MAX_GB,
  ensureQuotaRows,
  getFreshEntitlements,
  invalidateEntitlements,
} from "@/platform/entitlements";
import {
  assertStaffPermission,
  confirmStaffAction,
  isPlatformStaff,
  requestTrace,
  requireStaff,
  staffMay,
  type StaffPermission,
} from "@/platform/staff";
import { db } from "@/server";

import type { ModuleRegistry } from "./registry";

export { isPlatformStaff };

/**
 * Manual provisioning by platform staff (MOD-09). While payments are
 * handled by hand (pilots pay by bank transfer), a person of our team
 * assigns what a company may use: product quota, seats, modules and until
 * when. Everything is written in one transaction, with the staff member
 * and the reason in the company's audit log.
 *
 * Platform staff are rows of `platform_staff`, added only from the command
 * line. Being the titular of a company never makes someone staff.
 */

/**
 * Guard for the internal console and its actions: session, MFA already on,
 * platform staff and the permission of the screen (ADR 0096). Anyone else
 * gets "not found": the console does not announce itself.
 */
export async function requirePlatformStaff(
  permission: StaffPermission = "console.dashboard.read",
): Promise<{
  userId: string;
  name: string;
}> {
  const staff = await requireStaff(permission);
  return { userId: staff.userId, name: staff.name };
}

/** Capacity tiers proposed in the plan (prices are not validated yet, FUN-06). */
export const PROPOSED_TIERS = [
  { productLimit: 100, users: 2 },
  { productLimit: 500, users: 3 },
  { productLimit: 1000, users: 5 },
  { productLimit: 3000, users: 8 },
  { productLimit: 10000, users: 15 },
] as const;

const provisionSchema = z.object({
  productLimit: z.coerce
    .number("Escribe el cupo de productos.")
    .int("El cupo de productos debe ser un número entero.")
    .min(1, "El cupo de productos debe ser al menos 1.")
    .max(1_000_000, "El cupo de productos es demasiado grande."),
  users: z.coerce
    .number("Escribe los usuarios incluidos.")
    .int("Los usuarios deben ser un número entero.")
    .min(1, "Debe haber al menos 1 usuario.")
    .max(10_000, "El número de usuarios es demasiado grande."),
  // WMS-18: how many warehouses; 1 when not said.
  facilities: z.preprocess(
    (value) => (value === undefined || String(value).trim() === "" ? 1 : value),
    z.coerce
      .number("Escribe cuántos almacenes incluye.")
      .int("Los almacenes deben ser un número entero.")
      .min(1, "Debe haber al menos 1 almacén.")
      .max(500, "El número de almacenes es demasiado grande."),
  ),
  // WMS-67: GB for files; the default when not said.
  storageGb: z.preprocess(
    (value) =>
      value === undefined || String(value).trim() === ""
        ? FILE_STORAGE_DEFAULT_GB
        : value,
    z.coerce
      .number("Escribe cuántos GB de archivos incluye.")
      .int("El almacenamiento debe ser un número entero de GB.")
      .min(1, "Debe incluir al menos 1 GB.")
      .max(
        FILE_STORAGE_MAX_GB,
        `El máximo es ${FILE_STORAGE_MAX_GB.toLocaleString("es-MX")} GB.`,
      ),
  ),
  modules: z.array(z.string()).max(50),
  validUntil: z
    .date()
    .nullable()
    .refine((date) => date === null || date.getTime() > Date.now(), {
      message: "La vigencia debe terminar en el futuro.",
    }),
  reason: z
    .string()
    .trim()
    .min(5, "Escribe el motivo (por ejemplo, el pago que lo respalda).")
    .max(500, "El motivo es demasiado largo."),
});

export type ProvisionInput = {
  productLimit: number | string;
  users: number | string;
  /** Warehouses the plan includes (WMS-18); 1 when left out. */
  facilities?: number | string;
  /** GB of files the plan includes (WMS-67); the default when left out. */
  storageGb?: number | string;
  modules: string[];
  /** Null = without end date. */
  validUntil: Date | null;
  reason: string;
};
export type ProvisionField = keyof ProvisionInput;

export type ProvisionOptions = {
  /** What a module would leave halfway in the company (from the modules). */
  openWork?: (moduleId: string, organizationId: string) => Promise<string[]>;
  /** The person saw that work and removes the modules anyway. */
  acceptOpenWork?: boolean;
};

export type ProvisionResult =
  | { ok: true }
  | {
      ok: false;
      fieldErrors: Partial<Record<ProvisionField, string>>;
      formError?: string;
      /**
       * Modules being removed that leave work halfway (CMP-17): saving
       * again with `acceptOpenWork` removes them anyway.
       */
      openWork?: { module: string; lines: string[] }[];
    };

export type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];

/** Writes one entitlement. */
export async function setEntitlement(
  tx: Tx,
  organizationId: string,
  kind: "MODULE" | "LIMIT",
  key: string,
  value: number | null,
  validUntil: Date | null,
  now: Date,
) {
  const where = {
    organizationId_kind_key: { organizationId, kind, key },
  };
  const current = await tx.entitlement.findUnique({
    where,
    select: { validFrom: true, validUntil: true },
  });
  const live =
    current !== null &&
    current.validFrom <= now &&
    (current.validUntil === null || current.validUntil > now);
  await tx.entitlement.upsert({
    where,
    // A right that is already in force keeps its original start.
    update: { value, validUntil, ...(live ? {} : { validFrom: now }) },
    create: {
      id: newId(),
      organizationId,
      kind,
      key,
      value,
      validFrom: now,
      validUntil,
    },
  });
}

/**
 * What can refuse a plan without writing (ADR 0096): the form, the modules
 * and their dependencies, and the work halfway of what is removed. The
 * console checks it before asking for a code, and `provisionCompany` again.
 */
async function checkProvision(
  registry: ModuleRegistry,
  organizationId: string,
  input: ProvisionInput,
  options: ProvisionOptions,
): Promise<
  | Exclude<ProvisionResult, { ok: true }>
  | { ok: true; data: z.infer<typeof provisionSchema>; modules: string[] }
> {
  const parsed = provisionSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: Partial<Record<ProvisionField, string>> = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0] as ProvisionField;
      fieldErrors[field] ??= issue.message;
    }
    return { ok: false, fieldErrors };
  }
  const modules = [...new Set(parsed.data.modules)];

  const moduleError = (
    message: string,
  ): Exclude<ProvisionResult, { ok: true }> => ({
    ok: false,
    fieldErrors: { modules: message },
  });
  for (const id of modules) {
    if (!registry.has(id)) return moduleError("Uno de los módulos no existe.");
    const contract = registry.get(id);
    if (contract.availability !== "available") {
      return moduleError(`${contract.name} todavía no está disponible.`);
    }
    const missing = registry
      .dependenciesOf(id)
      .filter((dependency) => !modules.includes(dependency.id));
    if (missing.length > 0) {
      return moduleError(
        `${contract.name} necesita ${missing.map((m) => m.name).join(" y ")}.`,
      );
    }
  }
  if (!modules.includes(registry.base.id)) {
    return moduleError(
      `${registry.base.name} es la base y siempre va incluido.`,
    );
  }

  // CMP-17: taking a module away while it has work halfway is warned
  // first; the data stays readable (read-only) either way.
  if (options.openWork && !options.acceptOpenWork) {
    const active = (await getFreshEntitlements(organizationId)).modules;
    const openWork: { module: string; lines: string[] }[] = [];
    for (const id of active) {
      if (modules.includes(id) || !registry.has(id)) continue;
      const lines = await options.openWork(id, organizationId);
      if (lines.length > 0) {
        openWork.push({ module: registry.get(id).name, lines });
      }
    }
    if (openWork.length > 0) {
      return {
        ok: false,
        fieldErrors: {},
        formError: `${openWork.map((item) => item.module).join(" y ")} tiene trabajo sin terminar. Revísalo; si de todos modos lo quitas, sus datos quedan en solo lectura.`,
        openWork,
      };
    }
  }
  return { ok: true, data: parsed.data, modules };
}

/**
 * Assigns the plan of a company: limits, modules and validity. The set of
 * modules must contain the base and the dependencies of each one; modules
 * left out are closed (their data stays).
 */
export async function provisionCompany(
  registry: ModuleRegistry,
  staffUserId: string,
  organizationId: string,
  input: ProvisionInput,
  options: ProvisionOptions = {},
): Promise<ProvisionResult> {
  const staff = await assertStaffPermission(
    staffUserId,
    "console.plan.manage",
    { organizationId, action: "plan.provision" },
  );
  if (!staff) {
    return {
      ok: false,
      fieldErrors: {},
      formError: "No tienes permiso para hacer esto.",
    };
  }
  const checked = await checkProvision(
    registry,
    organizationId,
    input,
    options,
  );
  if (!checked.ok) return checked;
  const { productLimit, users, facilities, storageGb, validUntil, reason } =
    checked.data;
  const modules = checked.modules;

  const done = await db.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<
      { id: string }[]
    >`SELECT id FROM organization WHERE id = ${organizationId} FOR UPDATE`;
    if (rows.length === 0) return false;
    const now = new Date();
    // The counters exist from the moment there is a limit to count
    // against, created here under the lock of the company: the first
    // products or people never race to create them.
    await ensureQuotaRows(tx, organizationId);
    await setEntitlement(
      tx,
      organizationId,
      "LIMIT",
      "active_products",
      productLimit,
      validUntil,
      now,
    );
    await setEntitlement(
      tx,
      organizationId,
      "LIMIT",
      "users",
      users,
      validUntil,
      now,
    );
    await setEntitlement(
      tx,
      organizationId,
      "LIMIT",
      "facilities",
      facilities,
      validUntil,
      now,
    );
    await setEntitlement(
      tx,
      organizationId,
      "LIMIT",
      FILE_STORAGE_LIMIT_KEY,
      storageGb,
      validUntil,
      now,
    );
    for (const id of modules) {
      await setEntitlement(
        tx,
        organizationId,
        "MODULE",
        id,
        null,
        validUntil,
        now,
      );
    }
    // Modules left out stop now; nothing is deleted.
    await tx.entitlement.updateMany({
      where: {
        organizationId,
        kind: "MODULE",
        key: { notIn: modules },
        OR: [{ validUntil: null }, { validUntil: { gt: now } }],
      },
      data: { validUntil: now },
    });
    await recordAuditEvent(tx, {
      organizationId,
      actorUserId: staffUserId,
      action: "plan.provisioned",
      target: { type: "organization", id: organizationId },
      reason,
      metadata: {
        productLimit,
        users,
        facilities,
        storageGb,
        modules: registry.all
          .filter((m) => modules.includes(m.id))
          .map((m) => m.name),
        validUntil: validUntil ? validUntil.toISOString() : null,
        byPlatformStaff: true,
      },
    });
    const trace = await requestTrace();
    await recordPlatformEvent(tx, {
      actorUserId: staffUserId,
      actorRole: staff.role,
      action: "console.plan_assigned",
      outcome: "SUCCESS",
      organizationId,
      target: { type: "organization", id: organizationId },
      reason,
      correlationId: trace.correlationId,
      ipAddress: trace.ip,
      metadata: {
        productos: productLimit,
        usuarios: users,
        almacenes: facilities,
        archivosGb: storageGb,
        modulos: modules,
        vigenciaHasta: validUntil ? validUntil.toISOString() : null,
      },
    });
    return true;
  });
  if (!done) {
    return { ok: false, fieldErrors: {}, formError: "Esa empresa no existe." };
  }
  invalidateEntitlements(organizationId);
  return { ok: true };
}

export type ConfirmedProvisionResult =
  | ProvisionResult
  | { ok: false; stepUpError: string; stepUpField?: StepUpField };

/**
 * Assigns the plan after confirming who is at the keyboard (ADR 0096): the
 * only way the console screens call `provisionCompany`.
 */
export async function provisionCompanyWithConfirmation(
  registry: ModuleRegistry,
  staffUserId: string,
  organizationId: string,
  input: ProvisionInput,
  options: ProvisionOptions,
  confirmation: { password: string; code: string },
  headers: Headers,
): Promise<ConfirmedProvisionResult> {
  // Everything that refuses without writing is checked before a code is
  // spent: a typo, a missing dependency or the warning of work halfway
  // must not cost the person a code of their app. Only staff with the
  // permission get that far (the answer would tell nothing to others).
  if (!(await staffMay(staffUserId, "console.plan.manage"))) {
    return provisionCompany(
      registry,
      staffUserId,
      organizationId,
      input,
      options,
    );
  }
  const checked = await checkProvision(
    registry,
    organizationId,
    input,
    options,
  );
  if (!checked.ok) return checked;
  const confirmed = await confirmStaffAction(
    staffUserId,
    "console.plan.manage",
    confirmation,
    headers,
    { organizationId },
  );
  if (!confirmed.ok) {
    return {
      ok: false,
      stepUpError: confirmed.error,
      stepUpField: confirmed.field,
    };
  }
  return provisionCompany(
    registry,
    staffUserId,
    organizationId,
    input,
    options,
  );
}
