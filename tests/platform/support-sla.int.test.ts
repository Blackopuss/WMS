import { createHmac } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { newId } from "@/lib";
import {
  auth,
  confirmTotpEnrollment,
  startTotpEnrollment,
} from "@/platform/auth";
import {
  changeTicketStatus,
  countSlaAlerts,
  createSupportTicket,
  getCompanySupport,
  getSlaTemplate,
  getTicketForStaff,
  listSlaTemplates,
  listTicketsForStaff,
  logTicketTime,
  saveSlaTemplateWithConfirmation,
  saveSupportContractWithConfirmation,
  type SlaTemplateInput,
} from "@/platform/support";
import {
  measureTickets,
  saveSlaTemplate,
  saveSupportContract,
} from "@/platform/support/sla";
import { db } from "@/server";

import { company } from "../setup/production";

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

const stamp = Date.now();
let counter = 0;
const password = "una-frase-larga-y-segura";

async function staffRow(role: Role | null): Promise<string> {
  const user = await db.user.create({
    data: {
      id: newId(),
      name: `Personal ${role ?? "nadie"} ${++counter}`,
      email: `sla.${counter}.${stamp}@example.test`,
      emailVerified: true,
      twoFactorEnabled: true,
    },
  });
  if (role) await db.platformStaff.create({ data: { userId: user.id, role } });
  return user.id;
}

function totp(base32Secret: string): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const char of base32Secret.replace(/=+$/, "")) {
    bits += alphabet.indexOf(char).toString(2).padStart(5, "0");
  }
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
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
  const email = `sla.cuenta.${++counter}.${stamp}@example.test`;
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
    "x-forwarded-for": `10.108.${counter % 250}.1`,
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

function templateInput(
  name: string,
  overrides: Partial<SlaTemplateInput> = {},
): SlaTemplateInput {
  return {
    name,
    minutes: {
      p1First: "60",
      p1Resolution: "540",
      p2First: "240",
      p2Resolution: "1620",
      p3First: "540",
      p3Resolution: "2700",
      p4First: "1080",
      p4Resolution: "5400",
    },
    workDays: ["1", "2", "3", "4", "5"],
    startTime: "09:00",
    endTime: "18:00",
    timeZone: "America/Mexico_City",
    holidays: "",
    contractual: false,
    makeDefault: false,
    ...overrides,
  };
}

const generous = (name: string) =>
  templateInput(name, {
    minutes: {
      p1First: "100000",
      p1Resolution: "100000",
      p2First: "100000",
      p2Resolution: "100000",
      p3First: "100000",
      p3Resolution: "100000",
      p4First: "100000",
      p4Resolution: "100000",
    },
  });

async function template(admin: string, input: SlaTemplateInput) {
  const saved = await saveSlaTemplate(admin, null, input);
  if (!saved.ok) throw new Error(JSON.stringify(saved));
  return saved.templateId;
}

async function eventsOf(userId: string, action: string) {
  return db.platformAuditEvent.findMany({
    where: { actorUserId: userId, action },
    orderBy: { id: "asc" },
  });
}

const COMPANY_DAY = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Mexico_City",
});

function dayOffset(days: number): string {
  return COMPANY_DAY.format(new Date(Date.now() + days * 86_400_000));
}

async function oldTicket(
  owner: { organizationId: string; userId: string },
  number: number,
  daysAgo: number,
) {
  const id = newId();
  await db.supportTicket.create({
    data: {
      id,
      organizationId: owner.organizationId,
      number,
      subject: "Ticket de hace días",
      category: "OTHER",
      priority: "P1",
      createdByUserId: owner.userId,
      createdAt: new Date(Date.now() - daysAgo * 86_400_000),
    },
  });
  return id;
}

let admin: string;
let defaultTemplate: string;

beforeAll(async () => {
  admin = await staffRow("ADMIN");
  defaultTemplate = await template(
    admin,
    templateInput(`Por omisión ${stamp}`, { makeDefault: true }),
  );
});

describe("who reads and manages SLA", () => {
  it("ADMIN, SUPPORT and BILLING read; VIEWER and non-staff do not", async () => {
    const { owner } = await company(["inventory"]);
    for (const role of ["ADMIN", "SUPPORT", "BILLING"] as const) {
      const staff = await staffRow(role);
      expect(await listSlaTemplates(staff)).not.toBeNull();
      expect(await getSlaTemplate(staff, defaultTemplate)).not.toBeNull();
      expect(
        await getCompanySupport(staff, owner.organizationId),
      ).not.toBeNull();
    }
    for (const role of ["VIEWER", null] as const) {
      const staff = await staffRow(role);
      expect(await listSlaTemplates(staff)).toBeNull();
      expect(await getSlaTemplate(staff, defaultTemplate)).toBeNull();
      expect(await getCompanySupport(staff, owner.organizationId)).toBeNull();
    }
    const viewer = await staffRow("VIEWER");
    await listSlaTemplates(viewer);
    expect(
      (await eventsOf(viewer, "console.permission_denied")).length,
    ).toBeGreaterThan(0);
  });

  it("only ADMIN and BILLING create templates and contracts", async () => {
    const { owner } = await company(["inventory"]);
    for (const role of ["ADMIN", "BILLING"] as const) {
      const staff = await staffRow(role);
      const saved = await saveSlaTemplate(
        staff,
        null,
        templateInput(`De ${role} ${stamp}`),
      );
      expect(saved.ok).toBe(true);
    }
    const billing = await staffRow("BILLING");
    expect(
      await saveSupportContract(billing, owner.organizationId, null, {
        templateId: defaultTemplate,
        startsOn: dayOffset(-30),
        endsOn: "",
        includedHours: "10",
        notes: "",
      }),
    ).toMatchObject({ ok: true });
    for (const role of ["SUPPORT", "VIEWER", null] as const) {
      const staff = await staffRow(role);
      expect(
        await saveSlaTemplate(
          staff,
          null,
          templateInput(`No ${role} ${stamp}`),
        ),
      ).toEqual({
        ok: false,
        formError: "No tienes permiso para administrar SLA.",
      });
      expect(
        await saveSupportContract(staff, owner.organizationId, null, {
          templateId: defaultTemplate,
          startsOn: dayOffset(400),
          endsOn: "",
          includedHours: "",
          notes: "",
        }),
      ).toEqual({
        ok: false,
        formError: "No tienes permiso para administrar SLA.",
      });
    }
    expect(
      await db.supportContract.count({
        where: { organizationId: owner.organizationId },
      }),
    ).toBe(1);
  });
});

describe("templates", () => {
  it("rejects what does not make sense, without writing", async () => {
    const before = await db.supportSlaTemplate.count();
    const bad = await saveSlaTemplate(
      admin,
      null,
      templateInput("x", {
        minutes: { ...templateInput("").minutes, p2Resolution: "10" },
        workDays: [],
        startTime: "18:00",
        endTime: "09:00",
        timeZone: "America/Narnia",
        holidays: "2026-02-30",
      }),
    );
    expect(bad).toMatchObject({
      ok: false,
      fieldErrors: {
        name: expect.any(String),
        p2Resolution:
          "La resolución no puede ser menor que la primera respuesta.",
        workDays: "Elige al menos un día hábil.",
        endTime: "La hora de cierre debe ser después de la de inicio.",
        timeZone: expect.any(String),
        holidays: expect.stringContaining("2026-02-30"),
      },
    });
    expect(
      await saveSlaTemplate(admin, null, templateInput(`Por omisión ${stamp}`)),
    ).toEqual({
      ok: false,
      fieldErrors: { name: "Ya existe una plantilla con ese nombre." },
    });
    expect(await db.supportSlaTemplate.count()).toBe(before);
  });

  it("refuses targets the business hours cannot reach, without writing", async () => {
    const name = `Inalcanzable ${stamp}`;
    const refused = await saveSlaTemplate(
      admin,
      null,
      templateInput(name, {
        startTime: "09:00",
        endTime: "09:20",
        minutes: { ...templateInput("").minutes, p4Resolution: "100000" },
      }),
    );
    expect(refused).toMatchObject({
      ok: false,
      fieldErrors: {
        p4Resolution: expect.stringContaining("solo se pueden medir"),
      },
    });
    expect(
      (refused as { fieldErrors: Record<string, string> }).fieldErrors.p1First,
    ).toBeUndefined();
    expect(await db.supportSlaTemplate.count({ where: { name } })).toBe(0);
  });

  it("keeps holidays sorted and without repeats, and records the change", async () => {
    const id = await template(
      admin,
      templateInput(`Festivos ${stamp}`, {
        holidays: "2027-12-25\n2027-01-01, 2027-12-25",
      }),
    );
    expect((await getSlaTemplate(admin, id))?.holidays).toEqual([
      "2027-01-01",
      "2027-12-25",
    ]);
    const edited = await saveSlaTemplate(
      admin,
      id,
      templateInput(`Festivos ${stamp}`, { holidays: "", endTime: "24:00" }),
    );
    expect(edited).toEqual({ ok: true, templateId: id });
    expect(await getSlaTemplate(admin, id)).toMatchObject({
      holidays: [],
      endTime: "24:00",
    });
    expect(
      (await eventsOf(admin, "console.sla_template_changed")).some(
        (event) => event.targetId === id,
      ),
    ).toBe(true);
  });

  it("only one template is the default, also when two are chosen at once", async () => {
    const a = await template(admin, templateInput(`A ${stamp}`));
    const b = await template(admin, templateInput(`B ${stamp}`));
    const results = await Promise.all([
      saveSlaTemplate(
        admin,
        a,
        templateInput(`A ${stamp}`, { makeDefault: true }),
      ),
      saveSlaTemplate(
        admin,
        b,
        templateInput(`B ${stamp}`, { makeDefault: true }),
      ),
    ]);
    expect(results.every((result) => result.ok)).toBe(true);
    const defaults = await db.supportSlaTemplate.findMany({
      where: { defaultKey: 1 },
      select: { id: true },
    });
    expect(defaults).toHaveLength(1);
    expect([a, b]).toContain(defaults[0]!.id);
    await saveSlaTemplate(
      admin,
      defaultTemplate,
      templateInput(`Por omisión ${stamp}`, { makeDefault: true }),
    );
    expect(
      (
        await db.supportSlaTemplate.findFirstOrThrow({
          where: { defaultKey: 1 },
        })
      ).id,
    ).toBe(defaultTemplate);
  });

  it("two templates with the same name at once: one is created", async () => {
    const name = `Carrera ${stamp}`;
    const results = await Promise.all([
      saveSlaTemplate(admin, null, templateInput(name)),
      saveSlaTemplate(admin, null, templateInput(name)),
    ]);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(await db.supportSlaTemplate.count({ where: { name } })).toBe(1);
  });
});

describe("contracts", () => {
  it("never overlap, also when two are registered at once", async () => {
    const { owner } = await company(["inventory"]);
    const input = (startsOn: string, endsOn = "") => ({
      templateId: defaultTemplate,
      startsOn,
      endsOn,
      includedHours: "",
      notes: "",
    });
    const results = await Promise.all([
      saveSupportContract(
        admin,
        owner.organizationId,
        null,
        input(dayOffset(-10)),
      ),
      saveSupportContract(
        admin,
        owner.organizationId,
        null,
        input(dayOffset(-5)),
      ),
    ]);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    const refused = results.find((result) => !result.ok);
    expect(refused).toMatchObject({
      ok: false,
      fieldErrors: { startsOn: expect.stringContaining("Se encima") },
    });
    const [only] = await db.supportContract.findMany({
      where: { organizationId: owner.organizationId },
    });
    const ended = await saveSupportContract(
      admin,
      owner.organizationId,
      only!.id,
      input(only!.startsOn.toISOString().slice(0, 10), dayOffset(-1)),
    );
    expect(ended).toEqual({ ok: true, contractId: only!.id });
    expect(
      await saveSupportContract(
        admin,
        owner.organizationId,
        null,
        input(dayOffset(0)),
      ),
    ).toMatchObject({ ok: true });
    const support = await getCompanySupport(admin, owner.organizationId);
    expect(support?.contracts).toHaveLength(2);
    expect(support?.current?.startsOn).toBe(dayOffset(0));
  });

  it("validates dates and hours", async () => {
    const { owner } = await company(["inventory"]);
    expect(
      await saveSupportContract(admin, owner.organizationId, null, {
        templateId: defaultTemplate,
        startsOn: "2026-05-10",
        endsOn: "2026-05-01",
        includedHours: "1001",
        notes: "",
      }),
    ).toEqual({
      ok: false,
      fieldErrors: {
        endsOn: "El contrato no puede terminar antes de empezar.",
        includedHours: "Escribe horas enteras de 1 a 1,000, o déjalo vacío.",
      },
    });
    expect(
      await saveSupportContract(admin, owner.organizationId, null, {
        templateId: newId(),
        startsOn: "2026-05-10",
        endsOn: "",
        includedHours: "",
        notes: "",
      }),
    ).toEqual({
      ok: false,
      fieldErrors: { templateId: "Esa plantilla no existe." },
    });
  });

  it("a company never edits the contract of another one", async () => {
    const a = await company(["inventory"]);
    const b = await company(["inventory"]);
    const saved = await saveSupportContract(
      admin,
      a.owner.organizationId,
      null,
      {
        templateId: defaultTemplate,
        startsOn: "2026-01-01",
        endsOn: "",
        includedHours: "5",
        notes: "De A",
      },
    );
    if (!saved.ok) throw new Error("no contract");
    expect(
      await saveSupportContract(
        admin,
        b.owner.organizationId,
        saved.contractId,
        {
          templateId: defaultTemplate,
          startsOn: "2026-01-01",
          endsOn: "2026-01-02",
          includedHours: "",
          notes: "Intruso",
        },
      ),
    ).toEqual({ ok: false, formError: "Ese contrato no existe." });
    const row = await db.supportContract.findUniqueOrThrow({
      where: { id: saved.contractId },
    });
    expect(row).toMatchObject({
      organizationId: a.owner.organizationId,
      notes: "De A",
      endsOn: null,
    });
    expect(
      (await getCompanySupport(admin, b.owner.organizationId))?.contracts,
    ).toEqual([]);
    const events = await db.platformAuditEvent.findMany({
      where: {
        action: "console.support_contract_saved",
        targetId: saved.contractId,
      },
    });
    expect(events).toHaveLength(1);
    expect(events[0]!.eventOrganizationId).toBe(a.owner.organizationId);
  });

  it("adds up the hours of the month against the hours included", async () => {
    const { owner } = await company(["inventory"]);
    await saveSupportContract(admin, owner.organizationId, null, {
      templateId: defaultTemplate,
      startsOn: dayOffset(-90),
      endsOn: "",
      includedHours: "1",
      notes: "",
    });
    const created = await createSupportTicket(owner, {
      subject: "Necesito ayuda",
      category: "OTHER",
      priority: "P3",
      body: "Hola",
    });
    if (!created.ok) throw new Error("no ticket");
    const support = await staffRow("SUPPORT");
    expect(
      await logTicketTime(support, created.ticketId, {
        minutes: "50",
        note: "",
      }),
    ).toEqual({ ok: true });
    expect(
      await logTicketTime(support, created.ticketId, {
        minutes: "25",
        note: "",
      }),
    ).toEqual({ ok: true });
    const view = await getCompanySupport(admin, owner.organizationId);
    expect(view?.months[0]).toMatchObject({ minutes: 75, includedHours: 1 });
  });
});

describe("confirmation with password and code", () => {
  it("rejects bad data before spending the code, and refuses a wrong password", async () => {
    const billing = await staffAccount("BILLING");
    const { owner } = await company(["inventory"]);
    const code = totp(billing.secret);
    const invalid = await saveSupportContractWithConfirmation(
      billing.userId,
      owner.organizationId,
      null,
      {
        templateId: defaultTemplate,
        startsOn: "nada",
        endsOn: "",
        includedHours: "",
        notes: "",
      },
      { password: "", code: "" },
      billing.headers,
    );
    expect(invalid).toMatchObject({
      ok: false,
      fieldErrors: { startsOn: expect.any(String) },
    });
    const taken = await saveSlaTemplateWithConfirmation(
      billing.userId,
      null,
      templateInput(`Por omisión ${stamp}`),
      { password: "", code: "" },
      billing.headers,
    );
    expect(taken).toEqual({
      ok: false,
      fieldErrors: { name: "Ya existe una plantilla con ese nombre." },
    });
    await saveSupportContract(admin, owner.organizationId, null, {
      templateId: defaultTemplate,
      startsOn: "2025-01-01",
      endsOn: "2025-12-31",
      includedHours: "",
      notes: "",
    });
    const clash = await saveSupportContractWithConfirmation(
      billing.userId,
      owner.organizationId,
      null,
      {
        templateId: defaultTemplate,
        startsOn: "2025-06-01",
        endsOn: "2025-07-01",
        includedHours: "",
        notes: "",
      },
      { password: "", code: "" },
      billing.headers,
    );
    expect(clash).toMatchObject({
      ok: false,
      fieldErrors: { startsOn: expect.stringContaining("Se encima") },
    });
    expect(await eventsOf(billing.userId, "console.step_up_failed")).toEqual(
      [],
    );
    const wrong = await saveSlaTemplateWithConfirmation(
      billing.userId,
      null,
      templateInput(`Confirmada ${stamp}`),
      { password: "otra-contraseña-cualquiera", code },
      billing.headers,
    );
    expect(wrong).toMatchObject({ ok: false, stepUpField: "password" });
    expect(
      await db.supportSlaTemplate.count({
        where: { name: `Confirmada ${stamp}` },
      }),
    ).toBe(0);
    const right = await saveSupportContractWithConfirmation(
      billing.userId,
      owner.organizationId,
      null,
      {
        templateId: defaultTemplate,
        startsOn: "2026-01-01",
        endsOn: "",
        includedHours: "8",
        notes: "Contrato anual",
      },
      { password, code },
      billing.headers,
    );
    expect(right).toMatchObject({ ok: true });
  }, 60_000);
});

describe("measuring tickets", () => {
  it("writes the status history on every change and never changes it", async () => {
    const { owner } = await company(["inventory"]);
    const created = await createSupportTicket(owner, {
      subject: "Historial",
      category: "OTHER",
      priority: "P2",
      body: "Hola",
    });
    if (!created.ok) throw new Error("no ticket");
    const support = await staffRow("SUPPORT");
    expect(
      await changeTicketStatus(support, created.ticketId, "WAITING_CUSTOMER"),
    ).toEqual({ ok: true });
    const history = await db.supportTicketStatusChange.findMany({
      where: { ticketId: created.ticketId },
      orderBy: { changedAt: "asc" },
    });
    expect(history.map((row) => [row.fromStatus, row.toStatus])).toEqual([
      [null, "OPEN"],
      ["OPEN", "WAITING_CUSTOMER"],
    ]);
    await expect(
      db.supportTicketStatusChange.update({
        where: { id: history[0]!.id },
        data: { toStatus: "CLOSED" },
      }),
    ).rejects.toThrow();
    await expect(
      db.supportTicketStatusChange.delete({ where: { id: history[0]!.id } }),
    ).rejects.toThrow();
    const measured = await measureTickets([
      {
        id: created.ticketId,
        organizationId: owner.organizationId,
        priority: "P2",
        status: "WAITING_CUSTOMER",
        createdAt: history[0]!.changedAt,
        firstStaffResponseAt: null,
        closedAt: null,
      },
    ]);
    const sla = measured.get(created.ticketId);
    expect(sla).toMatchObject({ unavailable: false });
    if (sla && !sla.unavailable) {
      expect(sla.resolution.state).not.toBe("on_time");
    }
  });

  it("shows «No se puede calcular» instead of failing when a template cannot reach its targets", async () => {
    const { owner } = await company(["inventory"]);
    const narrow = await template(admin, templateInput(`Angosta ${stamp}`));
    await db.supportSlaTemplate.update({
      where: { id: narrow },
      data: {
        startMinute: 540,
        endMinute: 560,
        p4FirstResponseMinutes: 100000,
        p4ResolutionMinutes: 100000,
      },
    });
    await saveSupportContract(admin, owner.organizationId, null, {
      templateId: narrow,
      startsOn: dayOffset(-60),
      endsOn: "",
      includedHours: "",
      notes: "",
    });
    const id = newId();
    await db.supportTicket.create({
      data: {
        id,
        organizationId: owner.organizationId,
        number: 950,
        subject: "Plantilla imposible",
        category: "OTHER",
        priority: "P4",
        createdByUserId: owner.userId,
      },
    });
    const support = await staffRow("SUPPORT");
    expect((await getTicketForStaff(support, id))?.sla).toMatchObject({
      unavailable: true,
      templateId: narrow,
    });
    const companyName = (
      await db.organization.findUniqueOrThrow({
        where: { id: owner.organizationId },
      })
    ).name;
    const listed = await listTicketsForStaff(support, { company: companyName });
    expect(listed.rows.find((row) => row.id === id)?.sla).toMatchObject({
      state: "unknown",
      label: "No se puede calcular",
    });
    expect(
      (
        await listTicketsForStaff(support, {
          company: companyName,
          sla: "breached",
        })
      ).rows,
    ).toEqual([]);
    await expect(countSlaAlerts(support)).resolves.not.toBeNull();
  });

  it("marks an old unanswered ticket as breached and lists it under «Vencidos»", async () => {
    const { owner } = await company(["inventory"]);
    const old = await oldTicket(owner, 900, 10);
    const fresh = await createSupportTicket(owner, {
      subject: "Recién abierto",
      category: "OTHER",
      priority: "P4",
      body: "Hola",
    });
    if (!fresh.ok) throw new Error("no ticket");
    const companyName = (
      await db.organization.findUniqueOrThrow({
        where: { id: owner.organizationId },
      })
    ).name;
    const support = await staffRow("SUPPORT");
    const all = await listTicketsForStaff(support, { company: companyName });
    expect(all.seesSla).toBe(true);
    const byId = new Map(all.rows.map((row) => [row.id, row]));
    expect(byId.get(old)?.sla?.state).toBe("breached");
    expect(byId.get(fresh.ticketId)?.sla?.state).toBe("on_time");
    const breached = await listTicketsForStaff(support, {
      company: companyName,
      sla: "breached",
    });
    expect(breached.rows.map((row) => row.id)).toEqual([old]);
    const alerts = await countSlaAlerts(support);
    expect(alerts?.breached).toBeGreaterThanOrEqual(1);
    const detail = await getTicketForStaff(support, old);
    expect(detail?.sla).toMatchObject({
      templateId: defaultTemplate,
      overall: "breached",
      firstResponse: { state: "breached", targetMinutes: 60 },
    });
  });

  it("uses the template of the contract in force when the ticket was opened", async () => {
    const { owner } = await company(["inventory"]);
    const roomy = await template(admin, generous(`Holgada ${stamp}`));
    await saveSupportContract(admin, owner.organizationId, null, {
      templateId: roomy,
      startsOn: dayOffset(-60),
      endsOn: "",
      includedHours: "",
      notes: "",
    });
    const old = await oldTicket(owner, 901, 10);
    const detail = await getTicketForStaff(admin, old);
    expect(detail?.sla).toMatchObject({
      templateId: roomy,
      templateName: `Holgada ${stamp}`,
      firstResponse: { state: expect.stringMatching(/on_time|at_risk/) },
    });
  });

  it("does not compute SLA for staff without console.sla.read", async () => {
    const { owner } = await company(["inventory"]);
    const old = await oldTicket(owner, 902, 3);
    const billing = await staffRow("BILLING");
    expect(await countSlaAlerts(billing)).toBeNull();
    expect((await listTicketsForStaff(billing)).rows).toEqual([]);
    expect(await getTicketForStaff(billing, old)).toBeNull();
    const viewer = await staffRow("VIEWER");
    expect(await countSlaAlerts(viewer)).toBeNull();
    const nobody = await staffRow(null);
    expect(await countSlaAlerts(nobody)).toBeNull();
  });
});
