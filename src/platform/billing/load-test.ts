import "server-only";

import { randomBytes } from "node:crypto";

import { newId } from "@/lib";
import { recordAuditEvent, recordPlatformEvent } from "@/platform/audit";
import { insertInvitedAccount, prepareInvitedAccount } from "@/platform/auth";
import {
  assertSeatAvailable,
  checkInvitationRoles,
  disableMember,
  loadSubject,
  lockOrganization,
  type Role,
} from "@/platform/authorization";
import { getStaffMember } from "@/platform/staff";
import { LOCKING_TRANSACTION, db } from "@/server";

import { DEMO_PLAN, createDemoCompany } from "./demo";
import { provisionCompany } from "./provisioning";
import type { ModuleRegistry } from "./registry";

export const LOAD_TEST_EMAIL_DOMAIN = "carga.invalid";
export const LOAD_TEST_NAME_PREFIX = "Prueba de carga";
export const LOAD_TEST_MAX_PEOPLE = 30;
export const LOAD_TEST_ROLE_CYCLE: readonly Role[] = [
  "supervisor",
  "warehouse",
  "operator",
  "operator",
  "operator",
  "forklift",
  "forklift",
  "buyer",
  "manager",
  "viewer",
];

export type LoadTestPerson = { email: string; role: Role; userId: string };

export type CreateLoadTestResult =
  | {
      ok: true;
      organizationId: string;
      organizationName: string;
      ownerEmail: string;
      people: LoadTestPerson[];
      password: string;
    }
  | { ok: false; error: string };

export type DisableLoadTestResult =
  | {
      ok: true;
      disabled: string[];
      alreadyDisabled: number;
      passwordsChanged: number;
    }
  | { ok: false; error: string };

const NOT_ADMIN =
  "Ese correo no es de personal de plataforma con el rol ADMIN. No se hizo nada.";

function sharedPassword(): string {
  return randomBytes(18).toString("base64url");
}

function rolesFor(people: number): Role[] {
  return Array.from(
    { length: people },
    (_, index) => LOAD_TEST_ROLE_CYCLE[index % LOAD_TEST_ROLE_CYCLE.length]!,
  );
}

function today(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Mexico_City",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

async function adminStaffId(staffEmail: string): Promise<string | null> {
  const email = String(staffEmail ?? "")
    .trim()
    .toLowerCase();
  if (!email) return null;
  const user = await db.user.findUnique({
    where: { email },
    select: { id: true },
  });
  if (!user) return null;
  const staff = await getStaffMember(user.id);
  return staff?.role === "ADMIN" ? staff.userId : null;
}

async function currentPlan(organizationId: string) {
  const now = new Date();
  const rows = await db.entitlement.findMany({
    where: {
      organizationId,
      validFrom: { lte: now },
      OR: [{ validUntil: null }, { validUntil: { gt: now } }],
    },
    select: { kind: true, key: true, validUntil: true },
  });
  const users = rows.find((row) => row.kind === "LIMIT" && row.key === "users");
  return {
    validUntil: users?.validUntil ?? null,
    modules: rows.filter((row) => row.kind === "MODULE").map((row) => row.key),
  };
}

export async function createLoadTestCompany(
  registry: ModuleRegistry,
  staffEmail: string,
  input: { people: number; datasets: readonly string[] },
): Promise<CreateLoadTestResult> {
  const staffUserId = await adminStaffId(staffEmail);
  if (!staffUserId) return { ok: false, error: NOT_ADMIN };
  const people = Number(input.people);
  if (
    !Number.isInteger(people) ||
    people < 1 ||
    people > LOAD_TEST_MAX_PEOPLE
  ) {
    return {
      ok: false,
      error: `Las personas deben ser un número entero de 1 a ${LOAD_TEST_MAX_PEOPLE}.`,
    };
  }
  const dataset = input.datasets[0];
  if (!dataset) return { ok: false, error: "No hay juego de datos." };

  const now = new Date();
  const mark = `${now.getTime().toString(36)}${randomBytes(2).toString("hex")}`;
  const ownerEmail = `titular.carga.${mark}@${LOAD_TEST_EMAIL_DOMAIN}`;
  const organizationName = `${LOAD_TEST_NAME_PREFIX} ${today(now)}`;

  const owner = await prepareInvitedAccount({
    name: "Titular de la prueba de carga",
    password: sharedPassword(),
    acceptLegal: true,
  });
  if (!owner.ok) return { ok: false, error: "No se pudo preparar la cuenta." };
  const ownerUserId = await db.$transaction((tx) =>
    insertInvitedAccount(tx, {
      name: owner.name,
      email: ownerEmail,
      passwordHash: owner.passwordHash,
    }),
  );

  const demo = await createDemoCompany(
    registry,
    staffUserId,
    { email: ownerEmail, name: organizationName, dataset },
    { datasets: input.datasets },
  );
  if (!demo.ok) {
    return {
      ok: false,
      error:
        demo.formError ??
        Object.values(demo.fieldErrors)[0] ??
        "No se pudo crear la demostración.",
    };
  }
  const organizationId = demo.organizationId;

  const plan = await currentPlan(organizationId);
  if (!plan.validUntil) {
    return { ok: false, error: "La demostración quedó sin vigencia." };
  }
  const provisioned = await provisionCompany(
    registry,
    staffUserId,
    organizationId,
    {
      productLimit: DEMO_PLAN.productLimit,
      users: people + 1,
      facilities: DEMO_PLAN.facilities,
      storageGb: DEMO_PLAN.storageGb,
      modules: plan.modules,
      validUntil: plan.validUntil,
      reason: `Prueba de carga: ${people} cuentas de prueba`,
    },
  );
  if (!provisioned.ok) {
    return {
      ok: false,
      error:
        provisioned.formError ??
        Object.values(provisioned.fieldErrors)[0] ??
        "No se pudo ampliar el plan.",
    };
  }

  const roles = rolesFor(people);
  const owners = await loadSubject(organizationId, ownerUserId);
  for (const role of new Set(roles)) {
    const rule = checkInvitationRoles(owners, [role]);
    if (!rule.ok) {
      return {
        ok: false,
        error: `El rol ${role} no se puede dar (${rule.reason}).`,
      };
    }
  }

  const password = sharedPassword();
  const accounts: { email: string; role: Role; passwordHash: string }[] = [];
  for (const [index, role] of roles.entries()) {
    const prepared = await prepareInvitedAccount({
      name: `Carga ${index + 1}`,
      password,
      acceptLegal: true,
    });
    if (!prepared.ok) {
      return { ok: false, error: "No se pudo preparar una cuenta." };
    }
    accounts.push({
      email: `carga.${index + 1}.${mark}@${LOAD_TEST_EMAIL_DOMAIN}`,
      role,
      passwordHash: prepared.passwordHash,
    });
  }

  const created = await db.$transaction(async (tx) => {
    if (!(await lockOrganization(tx, organizationId))) {
      throw new Error("load_test_company_missing");
    }
    const rows: LoadTestPerson[] = [];
    for (const [index, account] of accounts.entries()) {
      await assertSeatAvailable(tx, organizationId);
      const userId = await insertInvitedAccount(tx, {
        name: `Carga ${index + 1}`,
        email: account.email,
        passwordHash: account.passwordHash,
      });
      const membershipId = newId();
      await tx.membership.create({
        data: { id: membershipId, organizationId, userId },
      });
      await tx.membershipRole.create({
        data: {
          id: newId(),
          organizationId,
          membershipId,
          role: account.role,
        },
      });
      await recordAuditEvent(tx, {
        organizationId,
        actorUserId: staffUserId,
        action: "team.load_test_member_added",
        target: { type: "user", id: userId },
        metadata: { roles: [account.role], membershipId },
      });
      rows.push({ email: account.email, role: account.role, userId });
    }
    await recordPlatformEvent(tx, {
      actorUserId: staffUserId,
      actorRole: "ADMIN",
      action: "console.load_test_company_created",
      outcome: "SUCCESS",
      organizationId,
      target: { type: "organization", id: organizationId },
      reason: `Prueba de carga con ${people} cuentas`,
      metadata: { cuentas: people, roles },
    });
    return rows;
  }, LOCKING_TRANSACTION);

  return {
    ok: true,
    organizationId,
    organizationName,
    ownerEmail,
    people: created,
    password,
  };
}

export async function disableLoadTestCompany(
  organizationId: string,
  staffEmail: string,
): Promise<DisableLoadTestResult> {
  const staffUserId = await adminStaffId(staffEmail);
  if (!staffUserId) return { ok: false, error: NOT_ADMIN };
  const organization = await db.organization.findUnique({
    where: { id: String(organizationId ?? "").slice(0, 36) },
    select: { id: true, name: true, isDemo: true, ownerUserId: true },
  });
  if (
    !organization ||
    !organization.isDemo ||
    !organization.name.startsWith(LOAD_TEST_NAME_PREFIX)
  ) {
    return {
      ok: false,
      error: "Esa empresa no es una prueba de carga. No se hizo nada.",
    };
  }
  const members = await db.membership.findMany({
    where: {
      organizationId: organization.id,
      userId: { not: organization.ownerUserId },
      user: {
        email: {
          startsWith: "carga.",
          endsWith: `@${LOAD_TEST_EMAIL_DOMAIN}`,
        },
      },
    },
    select: { userId: true, status: true, user: { select: { email: true } } },
    orderBy: { id: "asc" },
  });
  const disabled: string[] = [];
  let alreadyDisabled = 0;
  for (const member of members) {
    if (member.status !== "ACTIVE") {
      alreadyDisabled += 1;
      continue;
    }
    const result = await disableMember(
      organization.id,
      organization.ownerUserId,
      { userId: member.userId, reason: "Fin de la prueba de carga" },
    );
    if (!result.ok) {
      return {
        ok: false,
        error: `No se pudo desactivar ${member.user.email} (${result.reason}).`,
      };
    }
    disabled.push(member.user.email);
  }
  for (const member of members) {
    const fresh = await prepareInvitedAccount({
      name: "Cuenta de prueba de carga",
      password: sharedPassword(),
      acceptLegal: true,
    });
    if (!fresh.ok)
      return { ok: false, error: "No se pudo cambiar la contraseña." };
    await db.$transaction(async (tx) => {
      await tx.account.updateMany({
        where: { userId: member.userId, providerId: "credential" },
        data: { password: fresh.passwordHash },
      });
      await tx.session.deleteMany({ where: { userId: member.userId } });
    });
  }
  await db.$transaction((tx) =>
    recordPlatformEvent(tx, {
      actorUserId: staffUserId,
      actorRole: "ADMIN",
      action: "console.load_test_company_closed",
      outcome: "SUCCESS",
      organizationId: organization.id,
      target: { type: "organization", id: organization.id },
      reason: "Fin de la prueba de carga",
      metadata: {
        desactivadas: disabled.length,
        contrasenasCambiadas: members.length,
      },
    }),
  );
  return {
    ok: true,
    disabled,
    alreadyDisabled,
    passwordsChanged: members.length,
  };
}
