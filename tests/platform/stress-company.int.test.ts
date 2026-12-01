import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { newId } from "@/lib";
import { DEMO_DATASET_KEYS, moduleRegistry } from "@/modules/registry";
import {
  LOAD_TEST_EMAIL_DOMAIN,
  createLoadTestCompany,
  disableLoadTestCompany,
} from "@/platform/billing/load-test";
import { verifyPassword } from "@/platform/auth/password";
import { getEntitlements } from "@/platform/entitlements";
import { db } from "@/server";

import { createTestOrganization } from "../setup/organization";

const stamp = Date.now();
let counter = 0;
const companies: string[] = [];
const options = { datasets: DEMO_DATASET_KEYS };

async function newUser(name = "Persona") {
  return db.user.create({
    data: {
      id: newId(),
      name,
      email: `carga.prueba.${++counter}.${stamp}@example.test`,
      emailVerified: true,
    },
  });
}

let admin = { id: "", email: "" };
let viewer = { id: "", email: "" };
let bystander = "";

beforeAll(async () => {
  admin = await newUser("Personal ADMIN");
  await db.platformStaff.create({ data: { userId: admin.id, role: "ADMIN" } });
  viewer = await newUser("Personal VIEWER");
  await db.platformStaff.create({
    data: { userId: viewer.id, role: "VIEWER" },
  });
  const owner = await newUser("Titular de otra empresa");
  const other = await createTestOrganization({
    data: {
      id: newId(),
      name: "Otra empresa",
      ownerUserId: owner.id,
      memberships: { create: { id: newId(), userId: owner.id } },
    },
  });
  bystander = other.id;
});

afterAll(async () => {
  await db.job.deleteMany({ where: { organizationId: { in: companies } } });
  await db.$disconnect();
});

async function snapshot(organizationId: string) {
  const [memberships, roles, entitlements, audit, organization] =
    await Promise.all([
      db.membership.count({ where: { organizationId } }),
      db.membershipRole.count({ where: { organizationId } }),
      db.entitlement.count({ where: { organizationId } }),
      db.auditEvent.count({ where: { organizationId } }),
      db.organization.findUniqueOrThrow({ where: { id: organizationId } }),
    ]);
  return { memberships, roles, entitlements, audit, organization };
}

describe("stress:company crear", () => {
  it("does nothing without platform staff with the ADMIN role", async () => {
    const before = await db.organization.count();
    const users = await db.user.count();
    const someone = await newUser();
    for (const email of [viewer.email, someone.email, "nadie@example.test"]) {
      const result = await createLoadTestCompany(moduleRegistry, email, {
        people: 3,
        ...options,
      });
      expect(result).toMatchObject({ ok: false });
    }
    expect(await db.organization.count()).toBe(before);
    expect(await db.user.count()).toBe(users + 1);
  });

  it("refuses a number of people out of range", async () => {
    for (const people of [0, 31, 2.5, Number.NaN]) {
      const result = await createLoadTestCompany(moduleRegistry, admin.email, {
        people,
        ...options,
      });
      expect(result).toMatchObject({ ok: false });
    }
  });

  it("creates a demonstration with its accounts, roles and seats", async () => {
    const other = await snapshot(bystander);
    const result = await createLoadTestCompany(moduleRegistry, admin.email, {
      people: 10,
      ...options,
    });
    if (!result.ok) throw new Error(result.error);
    companies.push(result.organizationId);

    expect(result.password).toHaveLength(24);
    expect(result.organizationName).toMatch(
      /^Prueba de carga \d{4}-\d{2}-\d{2}$/,
    );
    expect(result.people.map((person) => person.role).sort()).toEqual(
      [
        "buyer",
        "forklift",
        "forklift",
        "manager",
        "operator",
        "operator",
        "operator",
        "supervisor",
        "viewer",
        "warehouse",
      ].sort(),
    );
    for (const person of result.people) {
      expect(person.email.endsWith(`@${LOAD_TEST_EMAIL_DOMAIN}`)).toBe(true);
    }

    const organization = await db.organization.findUniqueOrThrow({
      where: { id: result.organizationId },
      include: { owner: { select: { email: true } } },
    });
    expect(organization.isDemo).toBe(true);
    expect(organization.owner.email).toBe(result.ownerEmail);
    expect(
      await db.demoCompany.count({
        where: { organizationId: result.organizationId },
      }),
    ).toBe(1);

    const entitlements = await getEntitlements(result.organizationId);
    expect(entitlements.limit("users")).toBe(11);
    expect(entitlements.limit("active_products")).toBe(100);

    const members = await db.membership.findMany({
      where: { organizationId: result.organizationId, status: "ACTIVE" },
      include: {
        user: { select: { email: true, emailVerified: true } },
        roles: { select: { role: true } },
      },
    });
    expect(members).toHaveLength(11);
    for (const person of result.people) {
      const member = members.find((row) => row.userId === person.userId);
      expect(member?.user.email).toBe(person.email);
      expect(member?.user.emailVerified).toBe(true);
      expect(member?.roles.map((row) => row.role)).toEqual([person.role]);
    }
    expect(
      await db.platformAuditEvent.count({
        where: {
          actorUserId: admin.id,
          action: "console.load_test_company_created",
          eventOrganizationId: result.organizationId,
        },
      }),
    ).toBe(1);
    expect(
      await db.auditEvent.count({
        where: {
          organizationId: result.organizationId,
          action: "team.load_test_member_added",
          actorUserId: admin.id,
        },
      }),
    ).toBe(10);

    expect(await snapshot(bystander)).toEqual(other);
  }, 120_000);

  it("uses the roles in order when there are fewer people", async () => {
    const result = await createLoadTestCompany(moduleRegistry, admin.email, {
      people: 2,
      ...options,
    });
    if (!result.ok) throw new Error(result.error);
    companies.push(result.organizationId);
    expect(result.people.map((person) => person.role)).toEqual([
      "supervisor",
      "warehouse",
    ]);
    expect((await getEntitlements(result.organizationId)).limit("users")).toBe(
      3,
    );
  }, 60_000);
});

describe("stress:company desactivar", () => {
  it("disables the load-test accounts and nothing else", async () => {
    const result = await createLoadTestCompany(moduleRegistry, admin.email, {
      people: 3,
      ...options,
    });
    if (!result.ok) throw new Error(result.error);
    companies.push(result.organizationId);
    const other = await snapshot(bystander);
    const ids = result.people.map((person) => person.userId);
    const passwordOf = async (userId: string) =>
      (
        await db.account.findFirstOrThrow({
          where: { userId, providerId: "credential" },
          select: { password: true },
        })
      ).password!;
    for (const userId of ids) {
      expect(
        await verifyPassword({
          hash: await passwordOf(userId),
          password: result.password,
        }),
      ).toBe(true);
      await db.session.create({
        data: {
          id: newId(),
          userId,
          token: `carga-${newId()}`,
          expiresAt: new Date(Date.now() + 3_600_000),
        },
      });
    }

    expect(
      await disableLoadTestCompany(result.organizationId, viewer.email),
    ).toMatchObject({ ok: false });
    expect(await disableLoadTestCompany(bystander, admin.email)).toMatchObject({
      ok: false,
    });

    const closed = await disableLoadTestCompany(
      result.organizationId,
      admin.email,
    );
    expect(closed).toEqual({
      ok: true,
      disabled: result.people.map((person) => person.email),
      alreadyDisabled: 0,
      passwordsChanged: 3,
    });
    for (const userId of ids) {
      expect(
        await verifyPassword({
          hash: await passwordOf(userId),
          password: result.password,
        }),
      ).toBe(false);
    }
    expect(await db.session.count({ where: { userId: { in: ids } } })).toBe(0);
    const members = await db.membership.findMany({
      where: { organizationId: result.organizationId },
      select: { userId: true, status: true },
    });
    const owner = await db.organization.findUniqueOrThrow({
      where: { id: result.organizationId },
      select: { ownerUserId: true },
    });
    for (const member of members) {
      expect(member.status).toBe(
        member.userId === owner.ownerUserId ? "ACTIVE" : "DISABLED",
      );
    }
    expect(
      await db.user.count({
        where: { id: { in: result.people.map((person) => person.userId) } },
      }),
    ).toBe(3);

    expect(
      await disableLoadTestCompany(result.organizationId, admin.email),
    ).toEqual({
      ok: true,
      disabled: [],
      alreadyDisabled: 3,
      passwordsChanged: 3,
    });
    expect(await snapshot(bystander)).toEqual(other);
  }, 60_000);
});
