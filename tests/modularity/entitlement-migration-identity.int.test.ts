import { spawn } from "node:child_process";

import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  GRANTED_WITH_ACTION,
  GRANTED_WITH_OPERATION,
  applyModulesGrantedWith,
  planModulesGrantedWith,
} from "@/platform/billing/granted-with";
import { invalidateEntitlements } from "@/platform/entitlements";
import {
  COMMAND_LINE_MESSAGES,
  StaffConfirmationExpired,
  confirmStaffAtCommandLine,
  discardStaffConfirmation,
  type CommandLineField,
} from "@/platform/staff";
import { db } from "@/server";

import { companyWith } from "../setup/modules";
import {
  STAFF_PASSWORD,
  staffAccount,
  totpCode,
  type StaffAccount,
} from "../setup/staff-account";

const GRANTED = ["warehouse", "analytics"] as const;

const captured: string[] = [];

beforeEach(() => {
  captured.length = 0;
  for (const method of ["log", "error", "warn", "info", "debug"] as const) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      captured.push(args.map((arg) => String(arg)).join(" "));
    });
  }
});

afterEach(() => {
  vi.restoreAllMocks();
  invalidateEntitlements();
});
afterAll(() => db.$disconnect());

function answers(values: Partial<Record<CommandLineField, string | null>>) {
  const asked: CommandLineField[] = [];
  return {
    asked,
    ask: async (field: CommandLineField) => {
      asked.push(field);
      return field in values ? values[field]! : null;
    },
  };
}

const confirm = (
  email: string,
  ask: (field: CommandLineField) => Promise<string | null>,
) =>
  confirmStaffAtCommandLine({
    email,
    operation: GRANTED_WITH_OPERATION,
    ask,
  });

const sessionsOf = (userId: string) => db.session.count({ where: { userId } });

const failuresOf = (userId: string) =>
  db.platformAuditEvent.findMany({
    where: { actorUserId: userId, action: "console.step_up_failed" },
  });

async function legacyPlan() {
  const legacy = await companyWith(["inventory"]);
  const planned = await planModulesGrantedWith("inventory", GRANTED, {
    organizationIds: [legacy.organizationId],
  });
  expect(planned).toHaveLength(2);
  return { organizationId: legacy.organizationId, planned };
}

const rightsOf = (organizationId: string) =>
  db.entitlement.findMany({
    where: { organizationId, kind: "MODULE" },
    orderBy: { key: "asc" },
    select: { id: true, key: true, validUntil: true },
  });

function expectNoSecrets(secrets: string[], ...texts: unknown[]) {
  const all = [...captured, ...texts.map((text) => JSON.stringify(text))].join(
    "\n",
  );
  for (const secret of secrets) expect(all).not.toContain(secret);
}

describe("confirming who runs the entitlement migration (--personal)", () => {
  it("an administrator with the right password and code is confirmed, and the events name them", async () => {
    const admin = await staffAccount("ADMIN");
    const code = totpCode(admin.secret!);
    const result = await confirm(
      admin.email,
      answers({ password: STAFF_PASSWORD, code }).ask,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.confirmation).toMatchObject({
      userId: admin.userId,
      role: "ADMIN",
      operation: GRANTED_WITH_OPERATION,
    });
    const session = await db.session.findFirstOrThrow({
      where: { userId: admin.userId },
    });
    expect(session.expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(
      5 * 60_000,
    );
    expect(JSON.stringify(result.confirmation)).not.toContain(session.token);

    const { organizationId, planned } = await legacyPlan();
    const applied = await applyModulesGrantedWith(planned, {
      baseKey: "inventory",
      confirmation: result.confirmation,
    });
    expect(applied).toMatchObject({
      inserted: 2,
      skipped: 0,
      actorUserId: admin.userId,
    });
    const events = await db.platformAuditEvent.findMany({
      where: { correlationId: applied.correlationId },
    });
    expect(events).toHaveLength(2);
    for (const event of events) {
      expect(event).toMatchObject({
        action: GRANTED_WITH_ACTION,
        outcome: "SUCCESS",
        actorUserId: admin.userId,
        actorRole: "ADMIN",
      });
    }
    expect(
      events.find((event) => event.eventOrganizationId === organizationId),
    ).toBeDefined();
    expect(await sessionsOf(admin.userId)).toBe(0);
    expectNoSecrets([STAFF_PASSWORD, code, session.token], events);
  });

  it("an unknown email, an account without staff role and a staff member who is not an administrator are refused without a session", async () => {
    const outsider = await staffAccount(null);
    const support = await staffAccount("SUPPORT");
    const billing = await staffAccount("BILLING");
    for (const email of [
      `nadie.${Date.now()}@example.test`,
      outsider.email,
      support.email,
      billing.email,
    ]) {
      const result = await confirm(
        email,
        answers({ password: STAFF_PASSWORD, code: "123456" }).ask,
      );
      expect(result).toEqual({
        ok: false,
        reason: "denied",
        message: COMMAND_LINE_MESSAGES.denied,
      });
    }
    for (const account of [outsider, support, billing]) {
      expect(await sessionsOf(account.userId)).toBe(0);
    }
    expect(await failuresOf(outsider.userId)).toHaveLength(0);
    expect(await failuresOf(support.userId)).toHaveLength(1);
    expect(await failuresOf(billing.userId)).toHaveLength(1);
  });

  it("an administrator without two steps is refused", async () => {
    const admin = await staffAccount("ADMIN", { mfa: false });
    const result = await confirm(
      admin.email,
      answers({ password: STAFF_PASSWORD, code: "123456" }).ask,
    );
    expect(result).toMatchObject({ ok: false, reason: "denied" });
    expect(await sessionsOf(admin.userId)).toBe(0);
  });

  it("a wrong password is refused, counted and never logged", async () => {
    const admin = await staffAccount("ADMIN");
    const wrong = "otra-frase-que-no-es-la-buena";
    const code = totpCode(admin.secret!);
    const result = await confirm(
      admin.email,
      answers({ password: wrong, code }).ask,
    );
    expect(result).toEqual({
      ok: false,
      reason: "denied",
      message: COMMAND_LINE_MESSAGES.denied,
    });
    expect(await sessionsOf(admin.userId)).toBe(0);
    const failures = await failuresOf(admin.userId);
    expect(failures).toHaveLength(1);
    expect(failures[0]!.metadata).toMatchObject({ campo: "contraseña" });
    expectNoSecrets([wrong, code, STAFF_PASSWORD], result, failures);
  });

  it("a wrong code is refused with no session left and never logged", async () => {
    const admin = await staffAccount("ADMIN");
    const right = totpCode(admin.secret!);
    const wrong = right === "000000" ? "111111" : "000000";
    const result = await confirm(
      admin.email,
      answers({ password: STAFF_PASSWORD, code: wrong }).ask,
    );
    expect(result).toEqual({
      ok: false,
      reason: "wrong_code",
      message: COMMAND_LINE_MESSAGES.wrongCode,
    });
    expect(await sessionsOf(admin.userId)).toBe(0);
    expect((await failuresOf(admin.userId))[0]!.metadata).toMatchObject({
      campo: "código",
    });
    expectNoSecrets([STAFF_PASSWORD, wrong], result);
  });

  it("five failures lock the account for the command line too", async () => {
    const admin = await staffAccount("ADMIN");
    for (let attempt = 0; attempt < 5; attempt++) {
      await confirm(
        admin.email,
        answers({ password: `mala-frase-${attempt}-xxxx`, code: "123456" }).ask,
      );
    }
    const locked = await confirm(
      admin.email,
      answers({ password: STAFF_PASSWORD, code: totpCode(admin.secret!) }).ask,
    );
    expect(locked).toMatchObject({ ok: false, reason: "throttled" });
    expect(await sessionsOf(admin.userId)).toBe(0);
  });

  it("an app code works once: the same code again is refused", async () => {
    const admin = await staffAccount("ADMIN");
    const code = totpCode(admin.secret!);
    const first = await confirm(
      admin.email,
      answers({ password: STAFF_PASSWORD, code }).ask,
    );
    expect(first.ok).toBe(true);
    const again = await confirm(
      admin.email,
      answers({ password: STAFF_PASSWORD, code }).ask,
    );
    expect(again).toMatchObject({ ok: false, reason: "used_code" });
    expect(await sessionsOf(admin.userId)).toBe(1);
    if (first.ok) await discardStaffConfirmation(first.confirmation);
    expect(await sessionsOf(admin.userId)).toBe(0);
  });

  it("cancelling at either question asks nothing more and changes nothing", async () => {
    const admin = await staffAccount("ADMIN");
    const atPassword = answers({ password: null });
    expect(await confirm(admin.email, atPassword.ask)).toEqual({
      ok: false,
      reason: "cancelled",
      message: COMMAND_LINE_MESSAGES.cancelled,
    });
    expect(atPassword.asked).toEqual(["password"]);
    const atCode = answers({ password: STAFF_PASSWORD, code: null });
    expect(await confirm(admin.email, atCode.ask)).toMatchObject({
      ok: false,
      reason: "cancelled",
    });
    expect(atCode.asked).toEqual(["password", "code"]);
    expect(await sessionsOf(admin.userId)).toBe(0);
    expect(await failuresOf(admin.userId)).toHaveLength(0);
    const after = await confirm(
      admin.email,
      answers({ password: STAFF_PASSWORD, code: totpCode(admin.secret!) }).ask,
    );
    expect(after.ok).toBe(true);
    if (after.ok) await discardStaffConfirmation(after.confirmation);
  });

  it("a confirmation works once: applying again with it is refused and writes nothing", async () => {
    const admin = await staffAccount("ADMIN");
    const result = await confirm(
      admin.email,
      answers({ password: STAFF_PASSWORD, code: totpCode(admin.secret!) }).ask,
    );
    if (!result.ok) throw new Error(result.message);
    const one = await legacyPlan();
    await applyModulesGrantedWith(one.planned, {
      baseKey: "inventory",
      confirmation: result.confirmation,
    });
    const two = await legacyPlan();
    const before = await rightsOf(two.organizationId);
    const correlationId = crypto.randomUUID();
    await expect(
      applyModulesGrantedWith(two.planned, {
        baseKey: "inventory",
        confirmation: result.confirmation,
        correlationId,
      }),
    ).rejects.toBeInstanceOf(StaffConfirmationExpired);
    expect(await rightsOf(two.organizationId)).toEqual(before);
    const events = await db.platformAuditEvent.findMany({
      where: { correlationId },
    });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      outcome: "FAILED",
      actorUserId: admin.userId,
    });
    expect(events[0]!.metadata).toMatchObject({
      resultado: "revertida",
      error: "StaffConfirmationExpired",
    });
  });

  it("an expired confirmation, a disabled staff member or a lost administrator role write nothing", async () => {
    const cases: Array<(account: StaffAccount) => Promise<unknown>> = [
      (account) =>
        db.session.updateMany({
          where: { userId: account.userId },
          data: { createdAt: new Date(Date.now() - 6 * 60_000) },
        }),
      (account) =>
        db.session.updateMany({
          where: { userId: account.userId },
          data: { expiresAt: new Date(Date.now() - 1000) },
        }),
      (account) =>
        db.platformStaff.updateMany({
          where: { userId: account.userId },
          data: { disabledAt: new Date() },
        }),
      (account) =>
        db.platformStaff.updateMany({
          where: { userId: account.userId },
          data: { role: "BILLING" },
        }),
      (account) => db.session.deleteMany({ where: { userId: account.userId } }),
    ];
    for (const change of cases) {
      const admin = await staffAccount("ADMIN");
      const result = await confirm(
        admin.email,
        answers({ password: STAFF_PASSWORD, code: totpCode(admin.secret!) })
          .ask,
      );
      if (!result.ok) throw new Error(result.message);
      await change(admin);
      const { organizationId, planned } = await legacyPlan();
      const before = await rightsOf(organizationId);
      await expect(
        applyModulesGrantedWith(planned, {
          baseKey: "inventory",
          confirmation: result.confirmation,
        }),
      ).rejects.toBeInstanceOf(StaffConfirmationExpired);
      expect(await rightsOf(organizationId)).toEqual(before);
      await discardStaffConfirmation(result.confirmation);
      expect(await sessionsOf(admin.userId)).toBe(0);
    }
  });

  it("a confirmation for another operation is not accepted", async () => {
    const admin = await staffAccount("ADMIN");
    const result = await confirmStaffAtCommandLine({
      email: admin.email,
      operation: "otra-operacion",
      ask: answers({ password: STAFF_PASSWORD, code: totpCode(admin.secret!) })
        .ask,
    });
    if (!result.ok) throw new Error(result.message);
    const { organizationId, planned } = await legacyPlan();
    const before = await rightsOf(organizationId);
    await expect(
      applyModulesGrantedWith(planned, {
        baseKey: "inventory",
        confirmation: result.confirmation,
      }),
    ).rejects.toBeInstanceOf(StaffConfirmationExpired);
    expect(await rightsOf(organizationId)).toEqual(before);
    await discardStaffConfirmation(result.confirmation);
  });

  it("re-running with a new confirmation adds nothing and still names who ran it", async () => {
    const admin = await staffAccount("ADMIN");
    const { organizationId, planned } = await legacyPlan();
    const runs = [];
    for (const offset of [0, 1]) {
      const result = await confirm(
        admin.email,
        answers({
          password: STAFF_PASSWORD,
          code: totpCode(admin.secret!, offset),
        }).ask,
      );
      if (!result.ok) throw new Error(result.message);
      runs.push(
        await applyModulesGrantedWith(planned, {
          baseKey: "inventory",
          confirmation: result.confirmation,
        }),
      );
    }
    expect(
      runs.map(({ inserted, skipped }) => ({ inserted, skipped })),
    ).toEqual([
      { inserted: 2, skipped: 0 },
      { inserted: 0, skipped: 2 },
    ]);
    expect(
      (await rightsOf(organizationId)).filter((row) =>
        (GRANTED as readonly string[]).includes(row.key),
      ),
    ).toHaveLength(2);
    const summary = await db.platformAuditEvent.findFirstOrThrow({
      where: {
        correlationId: runs[1]!.correlationId,
        targetType: "entitlement_migration",
      },
    });
    expect(summary).toMatchObject({ actorUserId: admin.userId });
    expect(summary.metadata).toMatchObject({ insertados: 0, omitidos: 2 });
  });
});

function runScript(
  args: string[],
  input: string,
): Promise<{ code: number | null; out: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [
        "node_modules/tsx/dist/cli.mjs",
        "scripts/mod-c1-entitlements.mts",
        ...args,
      ],
      {
        env: {
          ...process.env,
          DATABASE_NAME: process.env.DATABASE_TEST_NAME ?? "wms_test",
        },
        stdio: ["pipe", "pipe", "pipe"],
      },
    );
    let out = "";
    child.stdout.on("data", (chunk) => (out += chunk));
    child.stderr.on("data", (chunk) => (out += chunk));
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, out }));
    child.stdin.end(input);
  });
}

describe("the command (never with --aplicar here)", () => {
  it("refuses --aplicar without --personal before asking or writing anything", async () => {
    const { organizationId } = await legacyPlan();
    const before = await rightsOf(organizationId);
    const run = await runScript(["--aplicar"], "");
    expect(run.code).toBe(1);
    expect(run.out).toContain("agrega --personal <correo>");
    expect(await rightsOf(organizationId)).toEqual(before);
  }, 60_000);

  it("confirms an administrator from standard input without writing, and leaves no session", async () => {
    const admin = await staffAccount("ADMIN");
    const { organizationId } = await legacyPlan();
    const before = await rightsOf(organizationId);
    const code = totpCode(admin.secret!);
    const run = await runScript(
      ["--personal", admin.email],
      `${STAFF_PASSWORD}\n${code}\n`,
    );
    expect(run.out).toContain("Identidad confirmada. No se escribió nada");
    expect(run.code).toBe(0);
    expect(run.out).not.toContain(STAFF_PASSWORD);
    expect(run.out).not.toContain(code);
    expect(await rightsOf(organizationId)).toEqual(before);
    expect(await sessionsOf(admin.userId)).toBe(0);
  }, 60_000);

  it("a wrong password or the input ending early ends with an error and no session", async () => {
    const admin = await staffAccount("ADMIN");
    const wrong = "frase-equivocada-del-script";
    const refused = await runScript(
      ["--personal", admin.email],
      `${wrong}\n123456\n`,
    );
    expect(refused.code).toBe(1);
    expect(refused.out).toContain(COMMAND_LINE_MESSAGES.denied);
    expect(refused.out).not.toContain(wrong);
    const cancelled = await runScript(
      ["--personal", admin.email],
      `${STAFF_PASSWORD}\n`,
    );
    expect(cancelled.code).toBe(1);
    expect(cancelled.out).toContain(COMMAND_LINE_MESSAGES.cancelled);
    expect(cancelled.out).not.toContain(STAFF_PASSWORD);
    expect(await sessionsOf(admin.userId)).toBe(0);
  }, 60_000);
});
