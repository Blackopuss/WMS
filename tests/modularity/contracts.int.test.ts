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

const KEPT_KEYS_OF_MOD_C1: Readonly<Record<string, string>> = {
  "inventory.capacity.mode": "warehouse",
  "inventory.putaway.mode": "warehouse",
  "inventory.putaway.preference": "warehouse",
  "inventory.containers.mode": "warehouse",
  "inventory.packing.mode": "warehouse",
  "inventory.picking.mode": "warehouse",
  "inventory.crossdock.mode": "warehouse",
  "inventory.replenishment.mode": "warehouse",
  "inventory.slotting.fast_classes": "warehouse",
  "inventory.slotting.consolidate": "warehouse",
  "inventory.slotting.limit": "warehouse",
  "inventory.abc.basis": "warehouse",
  "inventory.abc.cuts": "warehouse",
  "inventory.abc.period": "warehouse",
  "inventory.transfer_incoming": "warehouse",
  "inventory.transfer_differences": "warehouse",
  "inventory.replenishment": "warehouse",
  "inventory.cycle_counts": "warehouse",
  "inventory.facility_transfer": "warehouse",
};

const ownerOf = (key: string) => KEPT_KEYS_OF_MOD_C1[key] ?? prefixOf(key);

function wrongOwners(
  rows: readonly { key: string; module: string | null }[],
): string[] {
  return rows
    .filter((row) =>
      row.module === null
        ? moduleIds.includes(prefixOf(row.key))
        : !moduleIds.includes(row.module) || ownerOf(row.key) !== row.module,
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

  it("every key kept in MOD-C1 (ADR 0110, 3.3 and 3.5) is declared by its new module and by no other", () => {
    const declared = new Map<string, string | null | undefined>();
    for (const row of [...operationSettings, ...notificationTypes]) {
      declared.set(row.key, row.module);
    }
    for (const round of scheduledRounds) declared.set(round.name, round.module);
    for (const source of searchSources) {
      declared.set(source.kind, moduleOfPermission(source.permission));
    }
    for (const [key, module] of Object.entries(KEPT_KEYS_OF_MOD_C1)) {
      expect(declared.get(key), key).toBe(module);
    }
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
          moduleOfPermission(source.permission) !== ownerOf(source.kind),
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
        expect(ownerOf(round.name), round.name).toBe(round.module);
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
    warehouse: {
      dependsOn: ["inventory"],
      integratesWith: ["purchasing", "production", "quality"],
      conflictsWith: [],
    },
    analytics: {
      dependsOn: ["inventory"],
      integratesWith: [],
      conflictsWith: [],
    },
    purchasing: {
      dependsOn: ["inventory"],
      integratesWith: ["quality", "warehouse"],
      conflictsWith: [],
    },
    production: {
      dependsOn: ["inventory"],
      integratesWith: ["quality", "warehouse"],
      conflictsWith: [],
    },
    quality: {
      dependsOn: ["inventory"],
      integratesWith: ["production", "purchasing", "warehouse"],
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
