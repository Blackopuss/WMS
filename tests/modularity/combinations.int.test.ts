import { afterAll, afterEach, describe, expect, it } from "vitest";

import { NAV_ITEMS, visibleNavItems } from "@/components/app-shell/nav";
import {
  approvalTypes,
  automationCatalog,
  operationSettings,
  processDocuments,
  searchSources,
} from "@/modules/registry";
import { getApprovalRules } from "@/platform/approvals";
import { can, loadSubject } from "@/platform/authorization";
import { getAutomationFormCatalog } from "@/platform/automations";
import { entitles, moduleOfPermission } from "@/platform/billing";
import {
  getEntitlements,
  invalidateEntitlements,
} from "@/platform/entitlements";
import { organizationsWithModule } from "@/platform/jobs";
import { worksProcessStages } from "@/platform/processes";
import { runGlobalSearch } from "@/platform/search";
import { getOperationSettings } from "@/platform/settings";
import { db } from "@/server";

import {
  MODULE_IDS,
  companyWith,
  guardedServices,
  labelOf,
  validCombinations,
  type Actor,
} from "../setup/modules";
import { expectBalanced, journeysOf, rowsOfModules } from "./journeys";

const QUALITY_SERVICES_THAT_SERVE_PRODUCTION_E53 = [
  "cancelInspection",
  "countOpenInspections",
  "decideInspection",
  "discardInspectionPhoto",
  "findInspectionDecision",
  "getInspection",
  "getInspectionStart",
  "listInspections",
  "startInspection",
  "uploadInspectionPhoto",
];

const COMBINATIONS = [[] as string[], ...validCombinations()];

afterEach(() => invalidateEntitlements());
afterAll(() => db.$disconnect());

describe("the combinations of modules", () => {
  it("are the ones the contracts allow: since MOD-C1, every subset of the five optional modules with Inventario", () => {
    const optional = [
      "warehouse",
      "analytics",
      "purchasing",
      "production",
      "quality",
    ];
    const everySubset: string[] = [];
    for (let mask = 0; mask < 1 << optional.length; mask += 1) {
      const chosen = optional.filter((_, position) => mask & (1 << position));
      everySubset.push(
        MODULE_IDS.filter(
          (id) => id === "inventory" || chosen.includes(id),
        ).join(),
      );
    }
    const valid = validCombinations();
    expect(valid).toHaveLength(32);
    expect(valid.map((modules) => modules.join()).sort()).toEqual(
      everySubset.sort(),
    );
  });

  it("among the four modules of MOD-B, only the two combinations of Calidad without Producción are new", () => {
    const before = [
      "inventory",
      "inventory + production",
      "inventory + purchasing",
      "inventory + production + quality",
      "inventory + purchasing + production",
      "inventory + purchasing + production + quality",
    ];
    const ofTheFour = validCombinations()
      .filter(
        (modules) =>
          !modules.includes("warehouse") && !modules.includes("analytics"),
      )
      .map(labelOf);
    expect(ofTheFour.filter((label) => !before.includes(label)).sort()).toEqual(
      ["inventory + purchasing + quality", "inventory + quality"],
    );
    expect(before.every((label) => ofTheFour.includes(label))).toBe(true);
  });
});

describe("services of a module that is not contracted", () => {
  const reference: Record<string, string[]> = {};

  it("a company without a plan is refused by every service of every module", async () => {
    const actor = await companyWith([]);
    for (const id of MODULE_IDS) {
      reference[id] = await guardedServices(id, actor);
    }
    expect(reference.inventory!.length).toBeGreaterThan(150);
    expect(reference.purchasing!.length).toBeGreaterThan(40);
    expect(reference.production!.length).toBeGreaterThan(40);
    expect(reference.quality!.length).toBeGreaterThan(20);
    for (const name of QUALITY_SERVICES_THAT_SERVE_PRODUCTION_E53) {
      expect(reference.quality, name).toContain(name);
    }
  }, 300_000);

  for (const modules of validCombinations()) {
    const missing = MODULE_IDS.filter((id) => !modules.includes(id));
    if (missing.length === 0) continue;
    it(`${labelOf(modules)}: every service of ${missing.join(", ")} refuses`, async () => {
      const actor = await companyWith(modules);
      for (const id of missing) {
        const serves =
          id === "quality" && modules.includes("production")
            ? QUALITY_SERVICES_THAT_SERVE_PRODUCTION_E53
            : [];
        const expected = reference[id]!.filter(
          (name) => !serves.includes(name),
        );
        expect(await guardedServices(id, actor), id).toEqual(expected);
      }
    }, 300_000);
  }
});

async function expectOnlyContracted(actor: Actor, modules: readonly string[]) {
  const active = (moduleId: string | null) =>
    moduleId === null || modules.includes(moduleId);
  const entitlements = await getEntitlements(actor.organizationId);
  for (const id of MODULE_IDS) {
    expect(entitlements.moduleState(id), id).toBe(
      modules.includes(id) ? "active" : "none",
    );
  }

  const subject = await loadSubject(actor.organizationId, actor.userId);
  const processesOn = worksProcessStages(
    (permission) => can(subject, permission),
    (moduleId) => entitlements.moduleState(moduleId),
    processDocuments,
  );
  const allows = (permission: string) =>
    can(subject, permission as never) &&
    entitles(entitlements, permission) &&
    (permission !== "platform.process.work" || processesOn);
  expect(visibleNavItems(allows).map((item) => item.href)).toEqual(
    NAV_ITEMS.filter((item) => active(item.module)).map((item) => item.href),
  );

  const settings = await getOperationSettings(actor, operationSettings);
  expect(settings.map((setting) => setting.key).sort()).toEqual(
    operationSettings
      .filter((definition) => active(definition.module))
      .map((definition) => definition.key)
      .sort(),
  );

  const rules = await getApprovalRules(actor, approvalTypes);
  expect(rules.map((rule) => rule.key).sort()).toEqual(
    approvalTypes
      .filter((type) => active(type.module))
      .map((type) => type.key)
      .sort(),
  );

  const search = await runGlobalSearch(actor, "zz", searchSources);
  expect(search.searchable).toHaveLength(
    searchSources.filter((source) =>
      active(moduleOfPermission(source.permission)),
    ).length,
  );

  const automations = await getAutomationFormCatalog(actor, automationCatalog);
  expect(automations?.triggers.map((trigger) => trigger.key).sort()).toEqual(
    automationCatalog.triggers
      .filter((trigger) => active(trigger.module))
      .map((trigger) => trigger.key)
      .sort(),
  );

  for (const id of MODULE_IDS) {
    const companies = await organizationsWithModule(id);
    expect(companies.includes(actor.organizationId), id).toBe(
      modules.includes(id),
    );
  }
}

describe("what each combination offers and does", () => {
  for (const modules of COMBINATIONS) {
    it(`${labelOf(modules)}: offers only what it contracted, works end to end and balances`, async () => {
      const actor = await companyWith(modules);
      await expectOnlyContracted(actor, modules);
      await journeysOf(actor, modules);
      await expectBalanced(actor.organizationId);
      const rows = await rowsOfModules(actor.organizationId);
      for (const id of ["purchasing", "production", "quality"]) {
        if (modules.includes(id)) {
          expect(rows[id], id).toBeGreaterThan(0);
        } else {
          expect(rows[id], id).toBe(0);
        }
      }
    }, 300_000);
  }
});
