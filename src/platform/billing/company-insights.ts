import "server-only";

import type { SettingDefinition } from "@/platform/settings";
import { assertStaffPermission, staffMay } from "@/platform/staff";
import { db, forOrganization } from "@/server";

const DAY_MS = 86_400_000;
const USAGE_DAYS = 30;
export const COMPANY_HISTORY_LIMIT = 100;

async function companyExists(organizationId: string): Promise<boolean> {
  return (await db.organization.count({ where: { id: organizationId } })) === 1;
}

export type CompanySummaryExtras = {
  planStart: Date | null;
  lastActivity: { at: Date; action: string } | null;
};

export async function getCompanySummaryExtras(
  viewerUserId: string,
  organizationId: string,
): Promise<CompanySummaryExtras | null> {
  const id = String(organizationId).slice(0, 36);
  if (
    !(await assertStaffPermission(viewerUserId, "console.company.read", {
      organizationId: id,
    })) ||
    !(await companyExists(id))
  ) {
    return null;
  }
  const client = forOrganization(id);
  const seesPayments = await staffMay(viewerUserId, "console.payment.read");
  const activity = ADMIN_ACTIONS.filter(
    (action) => seesPayments || !PAYMENT_ACTIONS.has(action),
  );
  const [plan, last] = await Promise.all([
    client.entitlement.findFirst({
      where: { kind: "LIMIT", key: "active_products" },
      select: { validFrom: true },
    }),
    client.auditEvent.findFirst({
      where: { action: { in: activity } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { createdAt: true, action: true },
    }),
  ]);
  return {
    planStart: plan?.validFrom ?? null,
    lastActivity: last ? { at: last.createdAt, action: last.action } : null,
  };
}

export type CompanySettingView = {
  key: string;
  area: string;
  label: string;
  valueLabel: string;
  isDefault: boolean;
};

export type CompanyConfiguration = {
  settings: CompanySettingView[];
  approvalRulesOn: string[];
  facilities: number;
  customFields: number;
  automations: { active: number; total: number };
  terminals: number;
  apiKeys: number;
  webhooks: number;
};

export async function getCompanyConfiguration(
  viewerUserId: string,
  organizationId: string,
  definitions: readonly SettingDefinition[],
  activeModules: readonly string[],
): Promise<CompanyConfiguration | null> {
  const id = String(organizationId).slice(0, 36);
  if (
    !(await assertStaffPermission(viewerUserId, "console.company.config.read", {
      organizationId: id,
    })) ||
    !(await companyExists(id))
  ) {
    return null;
  }
  const client = forOrganization(id);
  const [
    saved,
    rules,
    facilities,
    customFields,
    automationsActive,
    automationsTotal,
    terminals,
    apiKeys,
    webhooks,
  ] = await Promise.all([
    client.organizationSetting.findMany({ select: { key: true, value: true } }),
    client.approvalRule.findMany({
      where: { enabled: true },
      select: { typeKey: true },
      orderBy: { typeKey: "asc" },
    }),
    client.facility.count({ where: { archivedAt: null } }),
    client.customField.count({ where: { archivedAt: null } }),
    client.automationRule.count({
      where: { archivedAt: null, status: "ACTIVE" },
    }),
    client.automationRule.count({ where: { archivedAt: null } }),
    client.sharedTerminal.count({ where: { removedAt: null } }),
    client.apiKey.count({ where: { revokedAt: null } }),
    client.webhookEndpoint.count({ where: { removedAt: null } }),
  ]);
  const byKey = new Map(saved.map((row) => [row.key, row.value]));
  const settings = definitions
    .filter(
      (definition) =>
        definition.module === null || activeModules.includes(definition.module),
    )
    .map((definition) => {
      const saved = byKey.get(definition.key);
      const value = definition.options.some((option) => option.value === saved)
        ? (saved as string)
        : definition.defaultValue;
      return {
        key: definition.key,
        area: definition.area,
        label: definition.label,
        valueLabel:
          definition.options.find((option) => option.value === value)?.label ??
          value,
        isDefault: value === definition.defaultValue,
      };
    });
  return {
    settings,
    approvalRulesOn: rules.map((rule) => rule.typeKey),
    facilities,
    customFields,
    automations: { active: automationsActive, total: automationsTotal },
    terminals,
    apiKeys,
    webhooks,
  };
}

export type CompanyUsage = {
  since: Date;
  storedFiles: number;
  jobs: { status: string; count: number }[];
  movements: number;
  outboundOrders: number;
  purchaseOrders: number;
  productionOrders: number;
  automationRuns: number;
  apiCallsMeasured: false;
};

export async function getCompanyUsage(
  viewerUserId: string,
  organizationId: string,
): Promise<CompanyUsage | null> {
  const id = String(organizationId).slice(0, 36);
  if (
    !(await assertStaffPermission(viewerUserId, "console.company.read", {
      organizationId: id,
    })) ||
    !(await companyExists(id))
  ) {
    return null;
  }
  const since = new Date(Date.now() - USAGE_DAYS * DAY_MS);
  const recent = { createdAt: { gte: since } };
  const client = forOrganization(id);
  const [
    storedFiles,
    jobs,
    movements,
    outboundOrders,
    purchaseOrders,
    productionOrders,
    automationRuns,
  ] = await Promise.all([
    client.storedFile.count({ where: { deletedAt: null } }),
    client.job.groupBy({
      by: ["status"],
      where: recent,
      _count: { _all: true },
      orderBy: { status: "asc" },
    }),
    client.stockMovement.count({ where: recent }),
    client.outboundOrder.count({ where: recent }),
    client.purchaseOrder.count({ where: recent }),
    client.productionOrder.count({ where: recent }),
    client.automationRun.count({ where: recent }),
  ]);
  return {
    since,
    storedFiles,
    jobs: jobs.map((row) => ({
      status: row.status,
      count: row._count._all,
    })),
    movements,
    outboundOrders,
    purchaseOrders,
    productionOrders,
    automationRuns,
    apiCallsMeasured: false,
  };
}

export const ADMIN_ACTIONS = [
  "organization.created",
  "ownership.transfer_offered",
  "ownership.transfer_cancelled",
  "ownership.transfer_declined",
  "ownership.transferred",
  "settings.changed",
  "facility.created",
  "facility.updated",
  "facility.archived",
  "facility.reactivated",
  "plan.provisioned",
  "plan.purchased",
  "demo.created",
  "payment.recorded",
  "payment.reversed",
  "support.granted",
  "support.revoked",
  "support.entered",
  "support.left",
  "module.activated",
  "module.deactivated",
  "terminal.registered",
  "terminal.removed",
  "terminal.locked",
  "terminal.cloned",
  "approval.rule_changed",
  "custom_field.created",
  "custom_field.changed",
  "custom_field.archived",
  "custom_field.restored",
  "api_key.created",
  "api_key.changed",
  "api_key.revoked",
  "webhook.created",
  "webhook.changed",
  "webhook.paused",
  "webhook.resumed",
  "webhook.secret_rotated",
  "webhook.removed",
  "automation.created",
  "automation.changed",
  "automation.enabled",
  "automation.disabled",
  "automation.archived",
  "automation.paused",
] as const;

const PAYMENT_ACTIONS = new Set([
  "payment.recorded",
  "payment.reversed",
  "plan.purchased",
  "console.payment_recorded",
  "console.payment_reversed",
]);

const PLAN_ACTIONS = new Set([
  "plan.provisioned",
  "plan.changed",
  "console.plan_assigned",
]);

export type CompanyHistoryEntry = {
  id: string;
  at: Date;
  source: "company" | "platform";
  action: string;
  who: "company" | "staff" | "system";
  staffRole: string | null;
  outcome: "SUCCESS" | "DENIED" | "FAILED";
  reason: string | null;
};

export async function getCompanyHistory(
  viewerUserId: string,
  organizationId: string,
): Promise<CompanyHistoryEntry[] | null> {
  const id = String(organizationId).slice(0, 36);
  if (
    !(await assertStaffPermission(
      viewerUserId,
      "console.company.history.read",
      {
        organizationId: id,
      },
    )) ||
    !(await companyExists(id))
  ) {
    return null;
  }
  const [seesPayments, seesPlans] = await Promise.all([
    staffMay(viewerUserId, "console.payment.read"),
    staffMay(viewerUserId, "console.plan.manage"),
  ]);
  const seesReason = (action: string) =>
    PAYMENT_ACTIONS.has(action)
      ? seesPayments
      : PLAN_ACTIONS.has(action)
        ? seesPayments || seesPlans
        : true;
  const actions = ADMIN_ACTIONS.filter(
    (action) => seesPayments || !PAYMENT_ACTIONS.has(action),
  );
  const [companyEvents, platformEvents] = await Promise.all([
    forOrganization(id).auditEvent.findMany({
      where: { action: { in: actions } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: COMPANY_HISTORY_LIMIT,
      select: {
        id: true,
        createdAt: true,
        action: true,
        actorUserId: true,
        reason: true,
      },
    }),
    db.platformAuditEvent.findMany({
      where: {
        eventOrganizationId: id,
        action: {
          notIn: seesPayments
            ? ["console.company_viewed"]
            : [...PAYMENT_ACTIONS, "console.company_viewed"],
        },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: COMPANY_HISTORY_LIMIT,
      select: {
        id: true,
        createdAt: true,
        action: true,
        actorRole: true,
        outcome: true,
        reason: true,
      },
    }),
  ]);
  const staffIds = new Set(
    (
      await db.platformStaff.findMany({
        where: {
          userId: {
            in: [
              ...new Set(
                companyEvents
                  .map((event) => event.actorUserId)
                  .filter((value): value is string => value !== null),
              ),
            ],
          },
        },
        select: { userId: true },
      })
    ).map((row) => row.userId),
  );
  const entries: CompanyHistoryEntry[] = [
    ...companyEvents.map((event) => ({
      id: event.id,
      at: event.createdAt,
      source: "company" as const,
      action: event.action,
      who:
        event.actorUserId === null
          ? ("system" as const)
          : staffIds.has(event.actorUserId)
            ? ("staff" as const)
            : ("company" as const),
      staffRole: null,
      outcome: "SUCCESS" as const,
      reason: seesReason(event.action) ? event.reason : null,
    })),
    ...platformEvents.map((event) => ({
      id: event.id,
      at: event.createdAt,
      source: "platform" as const,
      action: event.action,
      who: "staff" as const,
      staffRole: event.actorRole,
      outcome: event.outcome,
      reason: seesReason(event.action) ? event.reason : null,
    })),
  ];
  return entries
    .sort((a, b) =>
      b.at.getTime() === a.at.getTime()
        ? b.id.localeCompare(a.id)
        : b.at.getTime() - a.at.getTime(),
    )
    .slice(0, COMPANY_HISTORY_LIMIT);
}
