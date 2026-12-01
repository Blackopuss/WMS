import { afterAll, describe, expect, it } from "vitest";

import { newId } from "@/lib";
import { moduleRegistry, operationSettings } from "@/modules/registry";
import { grantSupportAccess } from "@/platform/authorization";
import {
  exportCompaniesForStaff,
  getCompanyConfiguration,
  getCompanyHistory,
  getCompanySummaryExtras,
  getCompanyUsage,
  listCompaniesForStaff,
  provisionCompany,
  recordManualPayment,
} from "@/platform/billing";
import { createOrganization } from "@/platform/tenancy";
import { db } from "@/server";

afterAll(async () => {
  await db.$disconnect();
});

type Role = "ADMIN" | "SUPPORT" | "BILLING" | "VIEWER";
const stamp = Date.now();
let counter = 0;

async function staffRow(role: Role | null) {
  const user = await db.user.create({
    data: {
      id: newId(),
      name: `Ficha ${role ?? "nadie"}`,
      email: `ficha.${++counter}.${stamp}@example.test`,
      emailVerified: true,
      twoFactorEnabled: true,
    },
  });
  if (role) await db.platformStaff.create({ data: { userId: user.id, role } });
  return user.id;
}

const admin = await staffRow("ADMIN");

async function company(name: string, modules = ["inventory"]) {
  const owner = await db.user.create({
    data: {
      id: newId(),
      name: `Persona Privada ${stamp}`,
      email: `ficha.titular.${++counter}.${stamp}@example.test`,
      emailVerified: true,
    },
  });
  const created = await createOrganization(owner.id, { name, timeZone: "" });
  if (!created.ok) throw new Error("company setup failed");
  const org = created.organizationId;
  const plan = await provisionCompany(moduleRegistry, admin, org, {
    productLimit: 100,
    users: 3,
    modules,
    validUntil: new Date(Date.now() + 40 * 86_400_000),
    reason: "Plan de prueba de la ficha",
  });
  if (!plan.ok) throw new Error("plan failed");
  return { org, owner };
}

const activeModules = ["inventory"];

describe("configuration tab (WMS-106)", () => {
  it("is for ADMIN and SUPPORT, read-only and without secrets", async () => {
    const { org } = await company(`Ficha config ${stamp}`);
    const support = await staffRow("SUPPORT");
    const configuration = await getCompanyConfiguration(
      support,
      org,
      operationSettings,
      activeModules,
    );
    expect(configuration).not.toBeNull();
    expect(configuration!.settings.length).toBeGreaterThan(0);
    expect(configuration!.settings.every((s) => s.isDefault)).toBe(true);
    expect(configuration!.facilities).toBe(1);
    expect(JSON.stringify(configuration)).not.toMatch(/https?:|secret|hash/i);
    for (const role of ["BILLING", "VIEWER", null] as const) {
      expect(
        await getCompanyConfiguration(
          await staffRow(role),
          org,
          operationSettings,
          activeModules,
        ),
      ).toBeNull();
    }
  });

  it("shows a changed setting as not the default", async () => {
    const { org } = await company(`Ficha ajuste ${stamp}`);
    const definition = operationSettings.find(
      (d) => d.module === "inventory" && d.options.length > 1,
    )!;
    const other = definition.options.find(
      (o) => o.value !== definition.defaultValue,
    )!;
    await db.organizationSetting.create({
      data: {
        id: newId(),
        organizationId: org,
        key: definition.key,
        value: other.value,
        updatedByUserId: admin,
      },
    });
    const configuration = await getCompanyConfiguration(
      admin,
      org,
      operationSettings,
      activeModules,
    );
    expect(
      configuration!.settings.find((s) => s.key === definition.key),
    ).toMatchObject({ valueLabel: other.label, isDefault: false });
  });
});

describe("usage tab (WMS-106)", () => {
  it("counts only that company and never invents API calls", async () => {
    const { org } = await company(`Ficha consumo ${stamp}`);
    const viewer = await staffRow("VIEWER");
    const usage = await getCompanyUsage(viewer, org);
    expect(usage).toMatchObject({
      storedFiles: 0,
      movements: 0,
      outboundOrders: 0,
      apiCallsMeasured: false,
    });
    expect(await getCompanyUsage(await staffRow(null), org)).toBeNull();
    expect(await getCompanyUsage(admin, newId())).toBeNull();
  });
});

describe("history tab (WMS-106)", () => {
  it("joins both logs, hides payments from support and never names people", async () => {
    const { org, owner } = await company(`Ficha historial ${stamp}`);
    const billing = await staffRow("BILLING");
    const paid = await recordManualPayment(billing, org, {
      amount: "1000",
      paidOn: new Date(Date.now() - 3 * 86_400_000).toISOString().slice(0, 10),
      reference: `HIS${stamp}`.slice(0, 30),
      months: "1",
      notes: "",
    });
    expect(paid.ok).toBe(true);
    await grantSupportAccess({ organizationId: org, userId: owner.id });

    const forBilling = await getCompanyHistory(billing, org);
    const billingActions = forBilling!.map((e) => e.action);
    expect(billingActions).toEqual(
      expect.arrayContaining([
        "plan.provisioned",
        "payment.recorded",
        "console.payment_recorded",
        "support.granted",
      ]),
    );

    const support = await staffRow("SUPPORT");
    const forSupport = await getCompanyHistory(support, org);
    const supportActions = forSupport!.map((e) => e.action);
    expect(supportActions).toContain("plan.provisioned");
    expect(supportActions).not.toContain("payment.recorded");
    expect(supportActions).not.toContain("console.payment_recorded");
    expect(supportActions).not.toContain("console.company_viewed");
    for (const entry of forSupport!.filter((e) =>
      ["plan.provisioned", "console.plan_assigned"].includes(e.action),
    )) {
      expect(entry.reason).toBeNull();
    }
    expect(
      forBilling!.find((e) => e.action === "plan.provisioned")?.reason,
    ).toBe("Plan de prueba de la ficha");

    const text = JSON.stringify([forBilling, forSupport]);
    expect(text).not.toContain("Persona Privada");
    expect(text).not.toContain(owner.email);
    expect(forSupport!.find((e) => e.action === "support.granted")?.who).toBe(
      "company",
    );

    expect(await getCompanyHistory(await staffRow("VIEWER"), org)).toBeNull();
  });
});

describe("summary (WMS-106)", () => {
  it("gives the plan start and the last administrative activity", async () => {
    const { org } = await company(`Ficha resumen ${stamp}`);
    const extras = await getCompanySummaryExtras(await staffRow("VIEWER"), org);
    expect(extras?.planStart).toBeInstanceOf(Date);
    expect(extras?.lastActivity?.action).toBe("plan.provisioned");
    expect(await getCompanySummaryExtras(await staffRow(null), org)).toBeNull();
  });

  it("never shows a payment as the last activity to staff without payments", async () => {
    const { org } = await company(`Ficha pago reciente ${stamp}`);
    const paid = await recordManualPayment(admin, org, {
      amount: "500",
      paidOn: new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10),
      reference: `ULT${stamp}`.slice(0, 30),
      months: "1",
      notes: "",
    });
    expect(paid.ok).toBe(true);
    const forBilling = await getCompanySummaryExtras(
      await staffRow("BILLING"),
      org,
    );
    expect(forBilling?.lastActivity?.action).toBe("payment.recorded");
    for (const role of ["SUPPORT", "VIEWER"] as const) {
      const extras = await getCompanySummaryExtras(await staffRow(role), org);
      expect(extras?.lastActivity?.action).toBe("plan.provisioned");
    }
  });
});

describe("list filters, order and export (WMS-106)", () => {
  it("combines state, module and search, and sorts by name", async () => {
    const tag = `Combinada ${stamp}`;
    const withPurchasing = await company(`${tag} B`, [
      "inventory",
      "purchasing",
    ]);
    const onlyInventory = await company(`${tag} A`);
    const byModule = await listCompaniesForStaff(admin, {
      search: tag,
      module: "purchasing",
      state: "vigente",
    });
    expect(byModule.rows.map((r) => r.id)).toEqual([withPurchasing.org]);
    const byName = await listCompaniesForStaff(admin, {
      search: tag,
      sort: "nombre",
    });
    expect(byName.rows.map((r) => r.id)).toEqual([
      onlyInventory.org,
      withPurchasing.org,
    ]);
  });

  it("searches word by word, in any order, as the console search does", async () => {
    const tag = `Palabras ${stamp}`;
    const { org } = await company(`${tag} Norte Industrial`);
    await company(`${tag} Sur`);
    const result = await listCompaniesForStaff(admin, {
      search: `industrial ${stamp} norte`,
    });
    expect(result.rows.map((row) => row.id)).toEqual([org]);
    expect(
      (await listCompaniesForStaff(admin, { search: `${tag} Oeste` })).total,
    ).toBe(0);
  });

  it("treats %, _ and backslash in the search as text", async () => {
    await company(`Literal ${stamp} 100%`);
    const percent = await listCompaniesForStaff(admin, {
      search: `${stamp} 100%`,
    });
    expect(percent.total).toBe(1);
    const wildcard = await listCompaniesForStaff(admin, {
      search: `Literal ${stamp}%`,
    });
    expect(wildcard.total).toBe(0);
    const underscore = await listCompaniesForStaff(admin, {
      search: `Literal_${stamp}`,
    });
    expect(underscore.total).toBe(0);
  });

  it("downloads for ADMIN and BILLING only, with contact only for them, and logs it", async () => {
    const tag = `Descarga ${stamp}`;
    const { owner } = await company(`${tag} uno`);
    const billing = await staffRow("BILLING");
    const result = await exportCompaniesForStaff(billing, { search: tag });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.table[0]).toContain("Correo del titular");
    expect(result.table.flat()).toContain(owner.email);
    expect(
      await db.platformAuditEvent.count({
        where: { actorUserId: billing, action: "console.companies_exported" },
      }),
    ).toBe(1);
    for (const role of ["SUPPORT", "VIEWER", null] as const) {
      expect(
        (await exportCompaniesForStaff(await staffRow(role), { search: tag }))
          .ok,
      ).toBe(false);
    }
  });
});
