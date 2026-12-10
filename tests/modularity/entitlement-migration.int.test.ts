import { afterAll, afterEach, describe, expect, it } from "vitest";

import {
  getEntitlements,
  invalidateEntitlements,
} from "@/platform/entitlements";
import {
  GRANTED_WITH_ACTION,
  GRANTED_WITH_OPERATION,
  applyModulesGrantedWith,
  insertStatementOf,
  planModulesGrantedWith,
} from "@/platform/billing/granted-with";
import {
  confirmStaffAtCommandLine,
  discardStaffConfirmation,
  type StaffConfirmation,
} from "@/platform/staff";
import { db } from "@/server";

import { companyWith } from "../setup/modules";
import { STAFF_PASSWORD, staffAccount, totpCode } from "../setup/staff-account";

const GRANTED = ["warehouse", "analytics"] as const;

const rowsOf = (organizationIds: string[]) =>
  db.entitlement.findMany({
    where: { organizationId: { in: organizationIds } },
    orderBy: [{ organizationId: "asc" }, { kind: "asc" }, { key: "asc" }],
    select: {
      id: true,
      organizationId: true,
      kind: true,
      key: true,
      value: true,
      validFrom: true,
      validUntil: true,
      subscriptionId: true,
      updatedAt: true,
    },
  });

const eventsOf = (correlationId: string) =>
  db.platformAuditEvent.findMany({
    where: { correlationId },
    orderBy: { id: "asc" },
  });

afterEach(() => invalidateEntitlements());

async function confirmed(
  account: { email: string; secret: string | null },
  stepOffset = 0,
): Promise<StaffConfirmation> {
  const result = await confirmStaffAtCommandLine({
    email: account.email,
    operation: GRANTED_WITH_OPERATION,
    ask: async (field) =>
      field === "password"
        ? STAFF_PASSWORD
        : totpCode(account.secret!, stepOffset),
  });
  if (!result.ok) throw new Error(result.message);
  return result.confirmation;
}
afterAll(() => db.$disconnect());

describe("the entitlement migration of MOD-C1 (ADR 0110, section 9 and 14)", () => {
  it("only inserts, copies the validity and subscription of Inventario, and does not repeat", async () => {
    const legacy = await companyWith([
      "inventory",
      "purchasing",
      "production",
      "quality",
    ]);
    const until = new Date(Date.now() + 4 * 24 * 60 * 60 * 1000);
    await db.entitlement.updateMany({
      where: { organizationId: legacy.organizationId, kind: "MODULE" },
      data: { validUntil: until },
    });
    const done = await companyWith(["inventory", "warehouse", "analytics"]);
    const half = await companyWith(["inventory", "warehouse"]);
    const none = await companyWith([]);
    const ids = [
      legacy.organizationId,
      done.organizationId,
      half.organizationId,
      none.organizationId,
    ];
    const before = await rowsOf(ids);

    const planned = await planModulesGrantedWith("inventory", GRANTED, {
      organizationIds: ids,
    });
    expect(planned.map((row) => [row.organizationId, row.key]).sort()).toEqual(
      [
        [legacy.organizationId, "analytics"],
        [legacy.organizationId, "warehouse"],
        [half.organizationId, "analytics"],
      ].sort(),
    );
    const inventoryOf = (organizationId: string) =>
      before.find(
        (row) =>
          row.organizationId === organizationId &&
          row.kind === "MODULE" &&
          row.key === "inventory",
      )!;
    for (const row of planned) {
      const base = inventoryOf(row.organizationId);
      expect(row.validFrom).toEqual(base.validFrom);
      expect(row.validUntil).toEqual(base.validUntil);
      expect(row.subscriptionId).toBe(base.subscriptionId);
      const statement = insertStatementOf(row);
      expect(statement.startsWith("INSERT INTO `entitlement`")).toBe(true);
      expect(statement).toContain("WHERE NOT EXISTS");
      expect(statement).not.toMatch(/\b(UPDATE|DELETE)\b/);
    }
    expect(await rowsOf(ids)).toEqual(before);

    expect(
      (await getEntitlements(legacy.organizationId)).hasModule("warehouse"),
    ).toBe(false);
    const admin = await staffAccount("ADMIN");
    const first = await applyModulesGrantedWith(planned, {
      baseKey: "inventory",
      confirmation: await confirmed(admin, 0),
      systemAccount: { name: "operador", sudoUser: null },
    });
    expect(first.actorUserId).toBe(admin.userId);
    expect({ inserted: first.inserted, skipped: first.skipped }).toEqual({
      inserted: 3,
      skipped: 0,
    });
    invalidateEntitlements();
    const after = await rowsOf(ids);
    for (const row of before) {
      expect(after.find((each) => each.id === row.id)).toEqual(row);
    }
    expect(after).toHaveLength(before.length + 3);
    const legacyState = await getEntitlements(legacy.organizationId);
    for (const key of [
      "inventory",
      "warehouse",
      "analytics",
      "purchasing",
      "production",
      "quality",
    ]) {
      expect(legacyState.moduleState(key), key).toBe("active");
    }
    expect(
      (await getEntitlements(none.organizationId)).hasModule("warehouse"),
    ).toBe(false);

    const second = await applyModulesGrantedWith(planned, {
      baseKey: "inventory",
      confirmation: await confirmed(admin, 1),
    });
    expect({ inserted: second.inserted, skipped: second.skipped }).toEqual({
      inserted: 0,
      skipped: 3,
    });
    const repeated = await eventsOf(second.correlationId);
    expect(repeated.map((event) => event.outcome)).toEqual([
      "SUCCESS",
      "SUCCESS",
      "SUCCESS",
    ]);
    expect(
      repeated.find((event) => event.targetType === "entitlement_migration")
        ?.metadata,
    ).toMatchObject({ insertados: 0, omitidos: 3, resultado: "aplicada" });
    expect(
      await planModulesGrantedWith("inventory", GRANTED, {
        organizationIds: ids,
      }),
    ).toEqual([]);
    expect(await rowsOf(ids)).toEqual(after);

    const events = await eventsOf(first.correlationId);
    expect(events).toHaveLength(3);
    for (const event of events) {
      expect(event).toMatchObject({
        action: GRANTED_WITH_ACTION,
        outcome: "SUCCESS",
        actorUserId: admin.userId,
        actorRole: "ADMIN",
      });
    }
    const summary = events.find(
      (event) => event.targetType === "entitlement_migration",
    )!;
    expect(summary.targetId).toBe(first.correlationId);
    expect(summary.metadata).toMatchObject({
      origen:
        "línea de comandos, con contraseña y segundo paso de una cuenta de personal",
      cuentaDelSistema: "operador",
      base: "inventory",
      insertados: 3,
      omitidos: 0,
      resultado: "aplicada",
    });
    const listed = (summary.metadata as { empresas: { id: string }[] })
      .empresas;
    expect(listed.map((company) => company.id).sort()).toEqual(
      [legacy.organizationId, half.organizationId].sort(),
    );
    const ofLegacy = events.find(
      (event) => event.eventOrganizationId === legacy.organizationId,
    )!;
    expect(ofLegacy.metadata).toMatchObject({
      agregados: ["warehouse", "analytics"],
      insertados: 2,
      omitidos: 0,
    });
    const ofHalf = events.find(
      (event) => event.eventOrganizationId === half.organizationId,
    )!;
    expect(ofHalf.metadata).toMatchObject({
      agregados: ["analytics"],
      insertados: 1,
    });
  });

  it("a failure rolls back every insert and leaves only a failed event", async () => {
    const legacy = await companyWith(["inventory"]);
    const planned = await planModulesGrantedWith("inventory", GRANTED, {
      organizationIds: [legacy.organizationId],
    });
    expect(planned).toHaveLength(2);
    const broken = [
      ...planned,
      {
        ...planned[0]!,
        id: crypto.randomUUID(),
        organizationId: crypto.randomUUID(),
      },
    ];
    const correlationId = crypto.randomUUID();
    const before = await rowsOf([legacy.organizationId]);
    const admin = await staffAccount("ADMIN");
    const confirmation = await confirmed(admin);
    await expect(
      applyModulesGrantedWith(broken, {
        baseKey: "inventory",
        confirmation,
        correlationId,
      }),
    ).rejects.toThrow();
    expect(await db.session.count({ where: { userId: admin.userId } })).toBe(1);
    await discardStaffConfirmation(confirmation);
    expect(await db.session.count({ where: { userId: admin.userId } })).toBe(0);
    expect(await rowsOf([legacy.organizationId])).toEqual(before);
    const events = await eventsOf(correlationId);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      action: GRANTED_WITH_ACTION,
      outcome: "FAILED",
      actorUserId: admin.userId,
      targetType: "entitlement_migration",
      targetId: correlationId,
    });
    expect(events[0]!.metadata).toMatchObject({
      insertados: 0,
      omitidos: 0,
      resultado: "revertida",
    });
    expect(
      await planModulesGrantedWith("inventory", GRANTED, {
        organizationIds: [legacy.organizationId],
      }),
    ).toHaveLength(2);
  });
});
