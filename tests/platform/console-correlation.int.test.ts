import { afterAll, describe, expect, it, vi } from "vitest";

import { REQUEST_ID_HEADER, newId } from "@/lib";
import { moduleRegistry } from "@/modules/registry";
import { provisionCompany, recordManualPayment } from "@/platform/billing";
import { confirmStaffAction } from "@/platform/staff";
import { createOrganization } from "@/platform/tenancy";
import { db } from "@/server";

let currentRequest = new Headers();

vi.mock("next/headers", () => ({
  headers: async () => currentRequest,
}));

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

const stamp = Date.now();
let counter = 0;

async function staffRow(role: "ADMIN" | "VIEWER") {
  const user = await db.user.create({
    data: {
      id: newId(),
      name: `Correlación ${role}`,
      email: `correlacion.${++counter}.${stamp}@example.test`,
      emailVerified: true,
      twoFactorEnabled: true,
    },
  });
  await db.platformStaff.create({ data: { userId: user.id, role } });
  return user.id;
}

async function company() {
  const owner = await db.user.create({
    data: {
      id: newId(),
      name: "Titular",
      email: `correlacion.titular.${++counter}.${stamp}@example.test`,
      emailVerified: true,
    },
  });
  const created = await createOrganization(owner.id, {
    name: `Correlación ${stamp}-${counter}`,
    timeZone: "",
  });
  if (!created.ok) throw new Error("company setup failed");
  return created.organizationId;
}

function request(id: string, ip: string) {
  currentRequest = new Headers({
    [REQUEST_ID_HEADER]: id,
    "x-forwarded-for": ip,
  });
}

describe("correlation of the platform log (WMS-105.3)", () => {
  it("every event of one request carries the id the proxy gave it", async () => {
    const admin = await staffRow("ADMIN");
    const org = await company();
    const id = crypto.randomUUID();
    request(id, "10.105.3.1");
    expect(
      await provisionCompany(moduleRegistry, admin, org, {
        productLimit: 100,
        users: 2,
        modules: ["inventory"],
        validUntil: new Date(Date.now() + 30 * 86_400_000),
        reason: "Plan de prueba de correlación",
      }),
    ).toEqual({ ok: true });
    const failed = await confirmStaffAction(
      admin,
      "console.payment.record",
      { password: "", code: "" },
      currentRequest,
      { organizationId: org },
    );
    expect(failed.ok).toBe(false);
    const events = await db.platformAuditEvent.findMany({
      where: { actorUserId: admin },
    });
    expect(events.length).toBeGreaterThan(0);
    expect(new Set(events.map((e) => e.correlationId))).toEqual(new Set([id]));
    expect(events.every((e) => e.ipAddress === "10.105.3.1")).toBe(true);
  });

  it("a refusal and the next request do not share an id", async () => {
    const viewer = await staffRow("VIEWER");
    const org = await company();
    const first = crypto.randomUUID();
    request(first, "10.105.3.2");
    await recordManualPayment(viewer, org, {
      amount: "100",
      paidOn: "2026-11-01",
      reference: "CORR",
      months: "1",
      notes: "",
    });
    const second = crypto.randomUUID();
    request(second, "10.105.3.2");
    await provisionCompany(moduleRegistry, viewer, org, {
      productLimit: 100,
      users: 2,
      modules: ["inventory"],
      validUntil: null,
      reason: "No tiene permiso",
    });
    const ids = (
      await db.platformAuditEvent.findMany({
        where: { actorUserId: viewer },
        orderBy: { id: "asc" },
      })
    ).map((e) => e.correlationId);
    expect(ids).toEqual([first, second]);
  });

  it("an id that is not well formed is never stored", async () => {
    const viewer = await staffRow("VIEWER");
    const org = await company();
    request("no-es-un-id", "10.105.3.3");
    await recordManualPayment(viewer, org, {
      amount: "100",
      paidOn: "2026-11-01",
      reference: "CORR2",
      months: "1",
      notes: "",
    });
    const [event] = await db.platformAuditEvent.findMany({
      where: { actorUserId: viewer },
    });
    expect(event?.correlationId).toMatch(/^[0-9a-f-]{36}$/);
    expect(event?.correlationId).not.toBe("no-es-un-id");
  });
});
