import { createHmac } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { newId } from "@/lib";
import { moduleRegistry } from "@/modules/registry";
import { recordPlatformEvent } from "@/platform/audit";
import {
  auth,
  confirmTotpEnrollment,
  startTotpEnrollment,
} from "@/platform/auth";
import {
  PERMISSIONS,
  enterSupport,
  grantSupportAccess,
  isAllowed,
  listOpenSupportAccess,
  listTeamMembers,
} from "@/platform/authorization";
import {
  createDemoCompany,
  createDemoCompanyWithConfirmation,
  getCompanyPlan,
  getConsoleOverview,
  listCompaniesForStaff,
  listManualPayments,
  previewDemoAccount,
  provisionCompany,
  provisionCompanyWithConfirmation,
  recordManualPayment,
  recordManualPaymentWithConfirmation,
  reverseManualPayment,
  type CompanyState,
} from "@/platform/billing";
import {
  ALL_STAFF_PERMISSIONS,
  confirmStaffAction,
  isPlatformStaff,
  listPlatformLog,
  listStaff,
  staffMay,
} from "@/platform/staff";
import { createOrganization, supportWindowFor } from "@/platform/tenancy";
import { db } from "@/server";
vi.mock("@/platform/auth/terminal-session", async (original) => {
  const real =
    await original<typeof import("@/platform/auth/terminal-session")>();
  return {
    ...real,
    terminalUserOfRequest: async () => null,
    assertNotTerminalSession: async () => {},
  };
});
afterAll(async () => {
  await db.$disconnect();
});
type Role = "ADMIN" | "SUPPORT" | "BILLING" | "VIEWER";
const password = "una-frase-larga-y-segura";
const stamp = Date.now();
let counter = 0;
function totp(base32Secret: string, step = 0): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const char of base32Secret.replace(/=+$/, "")) {
    bits += alphabet.indexOf(char).toString(2).padStart(5, "0");
  }
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000) + step));
  const mac = createHmac("sha1", key).update(counterBuf).digest();
  const offset = mac[mac.length - 1]! & 0x0f;
  return ((mac.readUInt32BE(offset) & 0x7fffffff) % 1000000)
    .toString()
    .padStart(6, "0");
}
function cookieFrom(response: Response, name: string): string {
  return (
    response.headers
      .getSetCookie()
      .find((c) => c.includes(`${name}=`) && !c.includes("Max-Age=0"))
      ?.split(";")[0] ?? ""
  );
}
async function staffAccount(role: Role) {
  const email = `consola.${++counter}.${stamp}@example.test`;
  await auth.api.signUpEmail({
    body: { name: `Personal ${role}`, email, password },
  });
  const user = await db.user.update({
    where: { email },
    data: { emailVerified: true },
  });
  const signedIn = await auth.api.signInEmail({
    body: { email, password },
    asResponse: true,
  });
  const headers = new Headers({
    "x-forwarded-for": `10.105.${counter % 250}.1`,
    cookie: cookieFrom(signedIn, "better-auth.session_token"),
  });
  const started = await startTotpEnrollment(user.id, { password }, headers);
  if (!started.ok) throw new Error(started.error);
  const confirmed = await confirmTotpEnrollment(
    user.id,
    { code: totp(started.secret) },
    headers,
  );
  if (!confirmed.ok) throw new Error(confirmed.error);
  const challenge = await auth.api.signInEmail({
    body: { email, password },
    asResponse: true,
  });
  const second = await auth.api.verifyTOTP({
    body: { code: totp(started.secret) },
    headers: new Headers({
      cookie: cookieFrom(challenge, "better-auth.two_factor"),
    }),
    asResponse: true,
  });
  headers.set("cookie", cookieFrom(second, "better-auth.session_token"));
  await db.platformStaff.create({ data: { userId: user.id, role } });
  return { userId: user.id, secret: started.secret, headers };
}
async function staffRow(role: Role | null, disabled = false) {
  const user = await db.user.create({
    data: {
      id: newId(),
      name: `Fila ${role ?? "nadie"}`,
      email: `consola.fila.${++counter}.${stamp}@example.test`,
      emailVerified: true,
      twoFactorEnabled: true,
    },
  });
  if (role) {
    await db.platformStaff.create({
      data: {
        userId: user.id,
        role,
        ...(disabled ? { disabledAt: new Date() } : {}),
      },
    });
  }
  return user.id;
}
async function newCompany(name = `Empresa consola ${stamp}-${++counter}`) {
  const owner = await db.user.create({
    data: {
      id: newId(),
      name: "Titular consola",
      email: `consola.titular.${++counter}.${stamp}@example.test`,
      emailVerified: true,
    },
  });
  const created = await createOrganization(owner.id, { name, timeZone: "" });
  if (!created.ok) throw new Error("company setup failed");
  return { org: created.organizationId, owner };
}
const plan = (validUntil: Date | null = null) => ({
  productLimit: 100,
  users: 2,
  modules: ["inventory"],
  validUntil,
  reason: "Plan de prueba de la consola",
});
const eventsOf = (actorUserId: string, action: string) =>
  db.platformAuditEvent.findMany({ where: { actorUserId, action } });
describe("roles of the platform staff in the services", () => {
  it("staff permissions never overlap with company permissions", () => {
    for (const permission of ALL_STAFF_PERMISSIONS) {
      expect((PERMISSIONS as readonly string[]).includes(permission)).toBe(
        false,
      );
    }
    for (const permission of PERMISSIONS) {
      expect(permission.startsWith("console.")).toBe(false);
    }
  });
  it("only ADMIN and BILLING assign plans; the others are refused and logged", async () => {
    for (const role of ["ADMIN", "BILLING"] as const) {
      const staff = await staffRow(role);
      const { org } = await newCompany();
      expect(
        await provisionCompany(moduleRegistry, staff, org, plan()),
      ).toEqual({ ok: true });
      const [event] = await eventsOf(staff, "console.plan_assigned");
      expect(event).toMatchObject({
        outcome: "SUCCESS",
        actorRole: role,
        eventOrganizationId: org,
        targetId: org,
      });
    }
    for (const role of ["SUPPORT", "VIEWER"] as const) {
      const staff = await staffRow(role);
      const { org } = await newCompany();
      expect(
        await provisionCompany(moduleRegistry, staff, org, plan()),
      ).toMatchObject({
        ok: false,
        formError: "No tienes permiso para hacer esto.",
      });
      expect(
        await db.entitlement.count({ where: { organizationId: org } }),
      ).toBe(0);
      const denied = await eventsOf(staff, "console.permission_denied");
      expect(denied).toHaveLength(1);
      expect(denied[0]).toMatchObject({
        outcome: "DENIED",
        actorRole: role,
        eventOrganizationId: org,
        metadata: {
          permiso: "console.plan.manage",
          operacion: "plan.provision",
        },
      });
    }
  });
  it("SUPPORT and VIEWER neither see nor move money", async () => {
    const admin = await staffRow("ADMIN");
    const { org } = await newCompany();
    await provisionCompany(
      moduleRegistry,
      admin,
      org,
      plan(new Date(Date.now() + 20 * 86400000)),
    );
    const payment = {
      amount: "1500",
      paidOn: new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10),
      reference: `REF${counter}${stamp}`.slice(0, 30),
      months: "1",
      notes: "",
    };
    for (const role of ["SUPPORT", "VIEWER"] as const) {
      const staff = await staffRow(role);
      expect(await recordManualPayment(staff, org, payment)).toMatchObject({
        ok: false,
      });
      expect(await listManualPayments(staff, org)).toEqual([]);
    }
    expect(
      await db.manualPayment.count({ where: { organizationId: org } }),
    ).toBe(0);
    const billing = await staffRow("BILLING");
    const recorded = await recordManualPayment(billing, org, payment);
    expect(recorded.ok).toBe(true);
    expect(await listManualPayments(billing, org)).toHaveLength(1);
    const support = await staffRow("SUPPORT");
    if (!recorded.ok) throw new Error("payment failed");
    expect(
      await reverseManualPayment(
        support,
        org,
        recorded.paymentId,
        "Error de captura",
      ),
    ).toMatchObject({ ok: false });
    expect(
      await reverseManualPayment(
        billing,
        org,
        recorded.paymentId,
        "Error de captura",
      ),
    ).toMatchObject({ ok: true });
  });
  it("the titular's contact is only for ADMIN and BILLING, also in the search", async () => {
    const name = `Contacto ${stamp} ${++counter}`;
    const { org, owner } = await newCompany(name);
    const support = await staffRow("SUPPORT");
    const viewer = await staffRow("VIEWER");
    const billing = await staffRow("BILLING");
    for (const staff of [support, viewer]) {
      const byName = await listCompaniesForStaff(staff, { search: name });
      expect(byName.seesContact).toBe(false);
      expect(byName.rows.map((r) => r.id)).toEqual([org]);
      expect(byName.rows[0]).toMatchObject({
        ownerName: null,
        ownerEmail: null,
      });
      expect(
        (await listCompaniesForStaff(staff, { search: owner.email })).rows,
      ).toEqual([]);
      expect(await getCompanyPlan(staff, org)).toMatchObject({
        ownerName: null,
        ownerEmail: null,
      });
    }
    const forBilling = await listCompaniesForStaff(billing, {
      search: owner.email,
    });
    expect(forBilling.rows[0]).toMatchObject({
      id: org,
      ownerEmail: owner.email,
    });
  });
  it("opening a company is logged; nobody outside the staff gets anything", async () => {
    const { org } = await newCompany();
    const viewer = await staffRow("VIEWER");
    expect(await getCompanyPlan(viewer, org)).toMatchObject({ id: org });
    expect(await eventsOf(viewer, "console.company_viewed")).toEqual([
      expect.objectContaining({ outcome: "SUCCESS", eventOrganizationId: org }),
    ]);
    const nobody = await staffRow(null);
    const former = await staffRow("ADMIN", true);
    for (const userId of [nobody, former]) {
      expect(await isPlatformStaff(userId)).toBe(false);
      expect(await getCompanyPlan(userId, org)).toBeNull();
      expect((await listCompaniesForStaff(userId)).rows).toEqual([]);
      expect(await getConsoleOverview(userId)).toBeNull();
      expect(await listOpenSupportAccess(userId)).toEqual([]);
      expect(await listManualPayments(userId, org)).toEqual([]);
      expect(
        await provisionCompany(moduleRegistry, userId, org, plan()),
      ).toMatchObject({
        ok: false,
      });
    }
  });
  it("only ADMIN reads the platform log and the staff", async () => {
    const admin = await staffRow("ADMIN");
    expect((await listPlatformLog(admin, {})).total).toBeGreaterThan(0);
    expect((await listStaff(admin)).length).toBeGreaterThan(0);
    for (const role of ["SUPPORT", "BILLING", "VIEWER"] as const) {
      const staff = await staffRow(role);
      expect(await listPlatformLog(staff, {})).toEqual({
        rows: [],
        total: 0,
        page: 1,
        pages: 1,
      });
      expect(await listStaff(staff)).toEqual([]);
    }
  });
  it("demonstrations are for ADMIN and BILLING", async () => {
    for (const role of ["SUPPORT", "VIEWER"] as const) {
      const staff = await staffRow(role);
      expect(
        await previewDemoAccount(staff, { email: "nadie@example.test" }),
      ).toMatchObject({ ok: false });
      expect(
        await createDemoCompany(
          moduleRegistry,
          staff,
          { email: "nadie@example.test", name: "Demo", dataset: "generic" },
          { datasets: ["generic"] },
        ),
      ).toMatchObject({
        ok: false,
        formError: "No tienes permiso para hacer esto.",
      });
    }
  });
  it("a role change works on the next call, without signing out", async () => {
    const staff = await staffRow("BILLING");
    expect(await staffMay(staff, "console.plan.manage")).toBe(true);
    await db.platformStaff.update({
      where: { userId: staff },
      data: { role: "VIEWER" },
    });
    expect(await staffMay(staff, "console.plan.manage")).toBe(false);
    const { org } = await newCompany();
    expect(
      await provisionCompany(moduleRegistry, staff, org, plan()),
    ).toMatchObject({
      ok: false,
    });
  });
  it("a new staff row without a role is VIEWER (least privilege)", async () => {
    const user = await staffRow(null);
    await db.platformStaff.create({ data: { userId: user } });
    const row = await db.platformStaff.findUniqueOrThrow({
      where: { userId: user },
    });
    expect(row.role).toBe("VIEWER");
    expect(await staffMay(user, "console.dashboard.read")).toBe(true);
    expect(await staffMay(user, "console.payment.record")).toBe(false);
  });
});
describe("refusals are logged once per person and permission", () => {
  it("repeating the same refused call does not flood the log", async () => {
    const viewer = await staffRow("VIEWER");
    const { org } = await newCompany();
    for (let i = 0; i < 5; i++) {
      await provisionCompany(moduleRegistry, viewer, org, plan());
    }
    expect(await eventsOf(viewer, "console.permission_denied")).toHaveLength(1);
    await listManualPayments(viewer, org);
    expect(await eventsOf(viewer, "console.permission_denied")).toHaveLength(2);
  });
});
describe("support access needs a role that enters companies", () => {
  it("BILLING cannot enter while the window is open; SUPPORT loses it with its role", async () => {
    const { org, owner } = await newCompany();
    await grantSupportAccess({ organizationId: org, userId: owner.id });
    const billing = await staffRow("BILLING");
    expect(await supportWindowFor(org, billing)).toBeNull();
    expect(await enterSupport(billing, newId(), org)).toMatchObject({
      ok: false,
    });
    expect(await eventsOf(billing, "console.permission_denied")).toHaveLength(
      1,
    );
    const support = await staffRow("SUPPORT");
    expect(await supportWindowFor(org, support)).not.toBeNull();
    await db.platformStaff.update({
      where: { userId: support },
      data: { role: "BILLING" },
    });
    expect(await supportWindowFor(org, support)).toBeNull();
  });
});
describe("support never reads the company's directory (WMS-105.1)", () => {
  it("with the titular's window open, people data stays closed in the services", async () => {
    const { org, owner } = await newCompany();
    await grantSupportAccess({ organizationId: org, userId: owner.id });
    const support = await staffRow("SUPPORT");
    expect(await isAllowed(org, support, "inventory.product.read")).toBe(true);
    for (const permission of [
      "platform.team.read",
      "platform.session.read",
      "platform.audit.read",
      "platform.terminal.read",
      "platform.billing.read",
      "inventory.worker_performance.read",
    ] as const) {
      expect({
        permission,
        allowed: await isAllowed(org, support, permission),
      }).toEqual({ permission, allowed: false });
    }
    await expect(listTeamMembers(org, support)).rejects.toMatchObject({
      code: "permission_denied",
    });
    expect((await listTeamMembers(org, owner.id)).length).toBeGreaterThan(0);
    const other = await newCompany();
    await expect(listTeamMembers(org, other.owner.id)).rejects.toMatchObject({
      code: "permission_denied",
    });
  });
});
describe("platform audit log", () => {
  it("is append-only for the application user", async () => {
    const admin = await staffRow("ADMIN");
    await recordPlatformEvent(db, {
      actorUserId: admin,
      action: "console.company_viewed",
      outcome: "SUCCESS",
    });
    const [event] = await eventsOf(admin, "console.company_viewed");
    await expect(
      db.platformAuditEvent.update({
        where: { id: event!.id },
        data: { outcome: "FAILED" },
      }),
    ).rejects.toThrow();
    await expect(
      db.platformAuditEvent.delete({ where: { id: event!.id } }),
    ).rejects.toThrow();
    await expect(
      db.platformAuditEvent.deleteMany({ where: { actorUserId: admin } }),
    ).rejects.toThrow();
    expect(await eventsOf(admin, "console.company_viewed")).toHaveLength(1);
  });
  it("never keeps secrets in its metadata and rejects bad action names", async () => {
    const admin = await staffRow("ADMIN");
    await recordPlatformEvent(db, {
      actorUserId: admin,
      action: "console.step_up_failed",
      outcome: "FAILED",
      metadata: {
        password: "no-debe-guardarse",
        code: "123456",
        token: "t",
        apiKey: "k",
        campo: "code",
      },
    });
    const [event] = await eventsOf(admin, "console.step_up_failed");
    expect(event!.metadata).toEqual({ campo: "code" });
    expect(JSON.stringify(event)).not.toContain("no-debe-guardarse");
    await expect(
      recordPlatformEvent(db, {
        actorUserId: admin,
        action: "DROP TABLE",
        outcome: "SUCCESS",
      }),
    ).rejects.toThrow();
  });
});
describe("re-authentication of critical operations", () => {
  it("only critical permissions go through it", async () => {
    const admin = await staffRow("ADMIN");
    await expect(
      confirmStaffAction(
        admin,
        "console.company.read",
        { password: "", code: "" },
        new Headers(),
      ),
    ).rejects.toThrow();
  });
  it("a wrong password changes nothing and is logged; the right ones assign the plan", async () => {
    const admin = await staffAccount("ADMIN");
    const { org } = await newCompany();
    const wrong = await provisionCompanyWithConfirmation(
      moduleRegistry,
      admin.userId,
      org,
      plan(),
      {},
      { password: "otra-contraseña-cualquiera", code: totp(admin.secret) },
      admin.headers,
    );
    expect(wrong).toMatchObject({ ok: false, stepUpField: "password" });
    expect(await db.entitlement.count({ where: { organizationId: org } })).toBe(
      0,
    );
    const failed = await eventsOf(admin.userId, "console.step_up_failed");
    expect(failed).toEqual([
      expect.objectContaining({
        outcome: "FAILED",
        metadata: { permiso: "console.plan.manage", campo: "password" },
      }),
    ]);
    const right = await provisionCompanyWithConfirmation(
      moduleRegistry,
      admin.userId,
      org,
      plan(),
      {},
      { password, code: totp(admin.secret) },
      admin.headers,
    );
    expect(right).toEqual({ ok: true });
    expect(
      await db.entitlement.count({ where: { organizationId: org } }),
    ).toBeGreaterThan(0);
  }, 60000);
  it("a code works once: the same code cannot register a second payment", async () => {
    const billing = await staffAccount("BILLING");
    const admin = await staffRow("ADMIN");
    const { org } = await newCompany();
    await provisionCompany(
      moduleRegistry,
      admin,
      org,
      plan(new Date(Date.now() + 20 * 86400000)),
    );
    const code = totp(billing.secret);
    const payment = (n: number) => ({
      amount: "900",
      paidOn: new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10),
      reference: `UNA${n}${stamp}`.slice(0, 30),
      months: "1",
      notes: "",
    });
    const first = await recordManualPaymentWithConfirmation(
      billing.userId,
      org,
      payment(1),
      { password, code },
      billing.headers,
    );
    expect(first.ok).toBe(true);
    const again = await recordManualPaymentWithConfirmation(
      billing.userId,
      org,
      payment(2),
      { password, code },
      billing.headers,
    );
    expect(again).toMatchObject({ ok: false, stepUpField: "code" });
    expect(
      await db.manualPayment.count({ where: { organizationId: org } }),
    ).toBe(1);
  }, 60000);
  it("a role without the permission is refused before typing spends a code", async () => {
    const viewer = await staffAccount("VIEWER");
    const admin = await staffRow("ADMIN");
    const { org } = await newCompany();
    await provisionCompany(
      moduleRegistry,
      admin,
      org,
      plan(new Date(Date.now() + 20 * 86400000)),
    );
    const code = totp(viewer.secret);
    const refused = await recordManualPaymentWithConfirmation(
      viewer.userId,
      org,
      {
        amount: "100",
        paidOn: new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10),
        reference: `VIS${stamp}`.slice(0, 30),
        months: "1",
        notes: "",
      },
      { password, code },
      viewer.headers,
    );
    expect(refused).toMatchObject({
      ok: false,
      stepUpError: "No tienes permiso para hacer esto.",
    });
    expect(
      await db.manualPayment.count({ where: { organizationId: org } }),
    ).toBe(0);
    expect(
      await eventsOf(viewer.userId, "console.permission_denied"),
    ).toHaveLength(1);
    expect(
      await eventsOf(viewer.userId, "console.step_up_failed"),
    ).toHaveLength(0);
  }, 60000);
  it("a payment typed wrong does not spend the code", async () => {
    const billing = await staffAccount("BILLING");
    const admin = await staffRow("ADMIN");
    const { org } = await newCompany();
    await provisionCompany(
      moduleRegistry,
      admin,
      org,
      plan(new Date(Date.now() + 20 * 86400000)),
    );
    const code = totp(billing.secret);
    const good = {
      amount: "700",
      paidOn: new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10),
      reference: `TYP${stamp}`.slice(0, 30),
      months: "1",
      notes: "",
    };
    const typo = await recordManualPaymentWithConfirmation(
      billing.userId,
      org,
      { ...good, amount: "setecientos" },
      { password, code },
      billing.headers,
    );
    expect(typo).toMatchObject({ ok: false });
    expect("fieldErrors" in typo && typo.fieldErrors.amount).toBeTruthy();
    const right = await recordManualPaymentWithConfirmation(
      billing.userId,
      org,
      good,
      { password, code },
      billing.headers,
    );
    expect(right.ok).toBe(true);
  }, 60000);
  it("a form with a mistake does not spend the code", async () => {
    const admin = await staffAccount("ADMIN");
    const { org } = await newCompany();
    const code = totp(admin.secret);
    const invalid = await provisionCompanyWithConfirmation(
      moduleRegistry,
      admin.userId,
      org,
      { ...plan(), productLimit: "no es un número" },
      {},
      { password, code },
      admin.headers,
    );
    expect(invalid).toMatchObject({ ok: false });
    expect(
      "fieldErrors" in invalid && invalid.fieldErrors.productLimit,
    ).toBeTruthy();
    const valid = await provisionCompanyWithConfirmation(
      moduleRegistry,
      admin.userId,
      org,
      plan(),
      {},
      { password, code },
      admin.headers,
    );
    expect(valid).toEqual({ ok: true });
  }, 60000);
});
describe("creating a demonstration asks for password and code (WMS-105.2)", () => {
  const datasets = { datasets: ["generic"] };
  async function demoAccount() {
    return db.user.create({
      data: {
        id: newId(),
        name: "Cuenta para demostración",
        email: `consola.demo.${++counter}.${stamp}@example.test`,
        emailVerified: true,
      },
    });
  }
  const demosOf = (email: string) =>
    db.organization.count({ where: { owner: { email }, isDemo: true } });

  it("refuses a wrong password or code and creates nothing", async () => {
    const admin = await staffAccount("ADMIN");
    const target = await demoAccount();
    const input = { email: target.email, name: "Demo uno", dataset: "generic" };
    const wrongPassword = await createDemoCompanyWithConfirmation(
      moduleRegistry,
      admin.userId,
      input,
      datasets,
      { password: "no-es-la-contraseña", code: totp(admin.secret) },
      admin.headers,
    );
    expect(wrongPassword).toMatchObject({ ok: false, stepUpField: "password" });
    const wrongCode = await createDemoCompanyWithConfirmation(
      moduleRegistry,
      admin.userId,
      input,
      datasets,
      { password, code: "000000" === totp(admin.secret) ? "111111" : "000000" },
      admin.headers,
    );
    expect(wrongCode).toMatchObject({ ok: false, stepUpField: "code" });
    expect(await demosOf(target.email)).toBe(0);
    const failed = await eventsOf(admin.userId, "console.step_up_failed");
    expect(failed.length).toBe(2);
    expect(JSON.stringify(failed)).not.toContain(password);
  }, 60_000);

  it("creates with the right ones, and the same code does not work twice", async () => {
    const billing = await staffAccount("BILLING");
    const first = await demoAccount();
    const second = await demoAccount();
    const code = totp(billing.secret);
    const created = await createDemoCompanyWithConfirmation(
      moduleRegistry,
      billing.userId,
      { email: first.email, name: "Demo dos", dataset: "generic" },
      datasets,
      { password, code },
      billing.headers,
    );
    expect(created.ok).toBe(true);
    expect(await demosOf(first.email)).toBe(1);
    expect(await eventsOf(billing.userId, "console.demo_created")).toHaveLength(
      1,
    );
    const reused = await createDemoCompanyWithConfirmation(
      moduleRegistry,
      billing.userId,
      { email: second.email, name: "Demo tres", dataset: "generic" },
      datasets,
      { password, code },
      billing.headers,
    );
    expect(reused).toMatchObject({ ok: false, stepUpField: "code" });
    expect(await demosOf(second.email)).toBe(0);
  }, 60_000);

  it("a form or account problem, or a role without the permission, never spends the code", async () => {
    const admin = await staffAccount("ADMIN");
    const target = await demoAccount();
    const code = totp(admin.secret);
    const badName = await createDemoCompanyWithConfirmation(
      moduleRegistry,
      admin.userId,
      { email: target.email, name: "x", dataset: "generic" },
      datasets,
      { password, code },
      admin.headers,
    );
    expect(badName).toMatchObject({ ok: false });
    expect("fieldErrors" in badName && badName.fieldErrors.name).toBeTruthy();
    const noAccount = await createDemoCompanyWithConfirmation(
      moduleRegistry,
      admin.userId,
      {
        email: `nadie.${stamp}@example.test`,
        name: "Demo",
        dataset: "generic",
      },
      datasets,
      { password, code },
      admin.headers,
    );
    expect(
      "fieldErrors" in noAccount && noAccount.fieldErrors.email,
    ).toBeTruthy();
    const support = await staffAccount("SUPPORT");
    const refused = await createDemoCompanyWithConfirmation(
      moduleRegistry,
      support.userId,
      { email: target.email, name: "Demo", dataset: "generic" },
      datasets,
      { password, code: totp(support.secret) },
      support.headers,
    );
    expect(refused).toMatchObject({
      ok: false,
      formError: "No tienes permiso para hacer esto.",
    });
    expect(
      await eventsOf(support.userId, "console.step_up_failed"),
    ).toHaveLength(0);
    const valid = await createDemoCompanyWithConfirmation(
      moduleRegistry,
      admin.userId,
      { email: target.email, name: "Demo cuatro", dataset: "generic" },
      datasets,
      { password, code },
      admin.headers,
    );
    expect(valid.ok).toBe(true);
  }, 60_000);

  it("an account of the staff never receives a demonstration, and no code is spent", async () => {
    const admin = await staffAccount("ADMIN");
    const target = await demoAccount();
    await db.platformStaff.create({
      data: { userId: target.id, role: "VIEWER" },
    });
    const result = await createDemoCompanyWithConfirmation(
      moduleRegistry,
      admin.userId,
      { email: target.email, name: "Demo cinco", dataset: "generic" },
      datasets,
      { password, code: totp(admin.secret) },
      admin.headers,
    );
    expect(result.ok).toBe(false);
    expect(await demosOf(target.email)).toBe(0);
    expect(await eventsOf(admin.userId, "console.step_up_failed")).toHaveLength(
      0,
    );
  }, 60_000);
});

describe("commercial state of the companies", () => {
  it("the dashboard counts and the list filters with the same condition", async () => {
    const admin = await staffRow("ADMIN");
    const tag = `Estado ${stamp}`;
    const day = 86400000;
    const make = async (label: string, until: Date | null | "none") => {
      const { org } = await newCompany(`${tag} ${label}`);
      if (until !== "none") {
        await provisionCompany(
          moduleRegistry,
          admin,
          org,
          plan(until === null ? null : new Date(Date.now() + day)),
        );
        if (until !== null) {
          await db.entitlement.updateMany({
            where: { organizationId: org },
            data: {
              validFrom: new Date(until.getTime() - 60 * day),
              validUntil: until,
            },
          });
        }
      }
      return org;
    };
    const expected: Record<string, CompanyState[]> = {
      [await make("sin fin", null)]: ["vigente"],
      [await make("lejos", new Date(Date.now() + 90 * day))]: ["vigente"],
      [await make("pronto", new Date(Date.now() + 5 * day))]: [
        "vigente",
        "por_vencer",
      ],
      [await make("vencida", new Date(Date.now() - day))]: ["vencida"],
      [await make("sin plan", "none")]: ["sin_plan"],
    };
    const states: CompanyState[] = [
      "vigente",
      "por_vencer",
      "vencida",
      "sin_plan",
      "demostracion",
      "soporte",
    ];
    const before = await getConsoleOverview(admin);
    for (const state of states) {
      const listed = await listCompaniesForStaff(admin, { search: tag, state });
      const ids = listed.rows.map((r) => r.id).sort();
      const want = Object.entries(expected)
        .filter(([, list]) => list.includes(state))
        .map(([id]) => id)
        .sort();
      expect({ state, ids }).toEqual({ state, ids: want });
      const all = await listCompaniesForStaff(admin, { state });
      expect(all.total).toBe(before![state]);
    }
  });
  it("pages in the database", async () => {
    const admin = await staffRow("ADMIN");
    const tag = `Paginas ${stamp}`;
    for (let i = 0; i < 27; i++) await newCompany(`${tag} ${i}`);
    const first = await listCompaniesForStaff(admin, { search: tag });
    expect(first).toMatchObject({ total: 27, page: 1, pages: 2 });
    expect(first.rows).toHaveLength(25);
    const second = await listCompaniesForStaff(admin, { search: tag, page: 2 });
    expect(second.rows).toHaveLength(2);
    const beyond = await listCompaniesForStaff(admin, {
      search: tag,
      page: 99,
    });
    expect(beyond.page).toBe(2);
    const ids = new Set([...first.rows, ...second.rows].map((r) => r.id));
    expect(ids.size).toBe(27);
  });
});
describe("structure of the console", () => {
  const root = path.join(process.cwd(), "src", "app");
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.(ts|tsx)$/.test(name)) files.push(full);
    }
  };
  walk(root);
  it("no screen calls a critical service without re-authentication", () => {
    const core =
      /\b(provisionCompany|recordManualPayment|reverseManualPayment|createDemoCompany)\b(?!WithConfirmation)/;
    const offenders = files.filter((file) =>
      core.test(readFileSync(file, "utf8")),
    );
    expect(offenders).toEqual([]);
  });
  it("every page and action of /interno checks the staff permission", () => {
    const interno = files.filter(
      (file) =>
        file.includes(`${path.sep}interno${path.sep}`) &&
        (file.endsWith("page.tsx") ||
          file.endsWith("actions.ts") ||
          file.endsWith("layout.tsx")),
    );
    expect(interno.length).toBeGreaterThan(5);
    for (const file of interno) {
      const text = readFileSync(file, "utf8");
      expect({
        file,
        guarded: /require(Staff|PlatformStaff)\(/.test(text),
      }).toEqual({
        file,
        guarded: true,
      });
    }
  });
});
