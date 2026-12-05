import { describe, expect, it } from "vitest";

import {
  approvalTypes,
  automationCatalog,
  moduleRegistry,
  notificationTypes,
  operationSettings,
  processDocuments,
  searchSources,
  webhookEventTypes,
} from "@/modules/registry";
import { jobHandlers } from "@/modules/registry/jobs";
import { scheduledRounds } from "@/modules/registry/rounds";
import { PERMISSIONS, isPermission } from "@/platform/authorization";
import { moduleOfPermission } from "@/platform/billing";
import { FILE_PURPOSES } from "@/platform/files";

const moduleIds = moduleRegistry.all.map((contract) => contract.id);
const prefixOf = (key: string) => key.split(".")[0] ?? "";
const CORE_PREFIXES = [
  "platform",
  "team",
  "approvals",
  "processes",
  "automations",
  "notifications",
  "support",
];

function wrongOwners(
  rows: readonly { key: string; module: string | null }[],
): string[] {
  return rows
    .filter((row) =>
      row.module === null
        ? moduleIds.includes(prefixOf(row.key))
        : !moduleIds.includes(row.module) || prefixOf(row.key) !== row.module,
    )
    .map((row) => row.key);
}

describe("every contribution to the core belongs to one registered module", () => {
  it("the contracts depend on the base and on registered modules only", () => {
    for (const contract of moduleRegistry.all) {
      const needs = moduleRegistry
        .dependenciesOf(contract.id)
        .map((dependency) => dependency.id);
      if (!contract.required) {
        expect(needs, contract.id).toContain(moduleRegistry.base.id);
      }
      for (const permission of contract.permissions) {
        expect(moduleOfPermission(permission), permission).toBe(contract.id);
      }
    }
    const owned = moduleRegistry.all.flatMap(
      (contract) => contract.permissions,
    );
    expect(
      owned.length +
        PERMISSIONS.filter((p) => p.startsWith("platform.")).length,
    ).toBe(PERMISSIONS.length);
  });

  it("operation settings", () => {
    expect(wrongOwners(operationSettings)).toEqual([]);
    expect(new Set(operationSettings.map((s) => s.key)).size).toBe(
      operationSettings.length,
    );
  });

  it("approval types, with permissions of their own module", () => {
    expect(wrongOwners(approvalTypes)).toEqual([]);
    for (const type of approvalTypes) {
      for (const permission of [
        ...type.requestPermissions,
        ...type.decidePermissions,
      ]) {
        expect(moduleOfPermission(permission), type.key).toBe(type.module);
      }
    }
  });

  it("notification types", () => {
    expect(wrongOwners(notificationTypes)).toEqual([]);
    const loose = notificationTypes
      .filter((type) => type.module === null)
      .map((type) => prefixOf(type.key))
      .filter((prefix) => !CORE_PREFIXES.includes(prefix));
    expect(loose).toEqual([]);
  });

  it("process documents and webhook events", () => {
    expect(wrongOwners(processDocuments)).toEqual([]);
    expect(wrongOwners(webhookEventTypes)).toEqual([]);
  });

  it("search sources read with a permission of the module they are named after", () => {
    const wrong = searchSources
      .filter(
        (source) =>
          moduleOfPermission(source.permission) !== prefixOf(source.kind),
      )
      .map((source) => source.kind);
    expect(wrong).toEqual([]);
  });

  it("automation triggers and actions", () => {
    expect(wrongOwners(automationCatalog.triggers)).toEqual([]);
    expect(wrongOwners(automationCatalog.actions)).toEqual([]);
  });

  it("scheduled rounds and background jobs", () => {
    for (const round of scheduledRounds) {
      const prefix = prefixOf(round.name);
      if (round.module === undefined) {
        expect(CORE_PREFIXES, round.name).toContain(prefix);
      } else {
        expect(moduleIds, round.name).toContain(round.module);
        expect(prefix, round.name).toBe(round.module);
      }
    }
    const loose = Object.keys(jobHandlers)
      .map(prefixOf)
      .filter(
        (prefix) =>
          !moduleIds.includes(prefix) && !CORE_PREFIXES.includes(prefix),
      );
    expect(loose).toEqual([]);
  });

  it("file purposes ask for permissions of the catalog", () => {
    for (const [purpose, rule] of Object.entries(FILE_PURPOSES)) {
      expect(isPermission(rule.write), purpose).toBe(true);
      expect(isPermission(rule.read), purpose).toBe(true);
    }
  });
});

describe("the relations between modules are the documented ones and no more", () => {
  const DOCUMENTED: Record<
    string,
    { dependsOn: string[]; integratesWith: string[]; conflictsWith: string[] }
  > = {
    inventory: {
      dependsOn: [],
      integratesWith: ["production"],
      conflictsWith: [],
    },
    purchasing: {
      dependsOn: ["inventory"],
      integratesWith: ["quality"],
      conflictsWith: [],
    },
    production: {
      dependsOn: ["inventory"],
      integratesWith: ["quality"],
      conflictsWith: [],
    },
    quality: {
      dependsOn: ["production"],
      integratesWith: ["purchasing"],
      conflictsWith: [],
    },
  };

  it("each contract declares exactly what docs/arquitectura/modularidad/dependencias.md says for the modules of today", () => {
    const declared = Object.fromEntries(
      moduleRegistry.all.map((contract) => [
        contract.id,
        {
          dependsOn: [...contract.dependsOn],
          integratesWith: [...(contract.integratesWith ?? [])],
          conflictsWith: [...(contract.conflictsWith ?? [])],
        },
      ]),
    );
    expect(declared).toEqual(DOCUMENTED);
  });

  it("an optional integration never makes a module needed: each side can be contracted without the other unless a dependency says so", () => {
    for (const contract of moduleRegistry.all) {
      for (const other of moduleRegistry.integrationsOf(contract.id)) {
        const needed = moduleRegistry
          .dependenciesOf(contract.id)
          .some((each) => each.id === other.id);
        expect(needed, `${contract.id} -> ${other.id}`).toBe(false);
      }
    }
  });
});
