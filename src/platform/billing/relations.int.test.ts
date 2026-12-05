import { describe, expect, it } from "vitest";

import { PERMISSIONS } from "@/platform/authorization";

import {
  defineModule,
  validateModuleContract,
  type ModuleContract,
} from "./contract";
import { createModuleRegistry, validateModuleRegistry } from "./registry";

const owned = (id: string) =>
  PERMISSIONS.filter((permission) => permission.startsWith(`${id}.`));

const contract = (
  id: string,
  relations: Partial<
    Pick<ModuleContract, "dependsOn" | "integratesWith" | "conflictsWith">
  > = {},
): ModuleContract => ({
  id,
  name: `Módulo ${id}`,
  version: "1.0.0",
  availability: "available",
  required: id === "inventory",
  dependsOn: id === "inventory" ? [] : ["inventory"],
  uses: [],
  permissions: owned(id),
  limits: [],
  ...relations,
});

const problemsOf = (contracts: ModuleContract[]) =>
  validateModuleRegistry(contracts).join("\n");

describe("optional integrations and conflicts in one contract", () => {
  it("a contract without them is valid and comes back as it was written", () => {
    const written = contract("purchasing");
    const defined = defineModule(written);
    expect(defined).toEqual(written);
    expect("integratesWith" in defined).toBe(false);
    expect("conflictsWith" in defined).toBe(false);
  });

  it("a contract with them comes back frozen", () => {
    const defined = defineModule(
      contract("purchasing", {
        integratesWith: ["quality"],
        conflictsWith: ["production"],
      }),
    );
    expect(defined.integratesWith).toEqual(["quality"]);
    expect(defined.conflictsWith).toEqual(["production"]);
    expect(Object.isFrozen(defined.integratesWith)).toBe(true);
    expect(Object.isFrozen(defined.conflictsWith)).toBe(true);
  });

  it.each([
    [{ integratesWith: ["purchasing"] }, "declare itself as integration"],
    [{ conflictsWith: ["purchasing"] }, "declare itself as conflict"],
    [{ integratesWith: ["quality", "quality"] }, "is repeated"],
    [{ integratesWith: ["Not An Id"] }, "is not a module id"],
    [{ integratesWith: ["inventory"] }, "is already a dependency"],
    [{ conflictsWith: ["inventory"] }, "is already a dependency"],
    [
      { integratesWith: ["quality"], conflictsWith: ["quality"] },
      "cannot be both an integration and a conflict",
    ],
    [
      { integratesWith: "quality" as unknown as string[] },
      "integratesWith must be a list",
    ],
  ])("%j is refused: %s", (relations, problem) => {
    expect(
      validateModuleContract(contract("purchasing", relations)).join("\n"),
    ).toContain(problem);
  });

  it("the required base cannot conflict with anything", () => {
    expect(
      validateModuleContract(
        contract("inventory", { conflictsWith: ["purchasing"] }),
      ).join("\n"),
    ).toContain("the required base cannot conflict");
  });
});

describe("optional integrations and conflicts in the registry", () => {
  it("an integration declared by both sides is accepted and can be asked from each", () => {
    const registry = createModuleRegistry([
      contract("inventory"),
      contract("purchasing", { integratesWith: ["quality"] }),
      contract("quality", { integratesWith: ["purchasing"] }),
    ]);
    expect(
      registry.integrationsOf("purchasing").map((each) => each.id),
    ).toEqual(["quality"]);
    expect(registry.integrationsOf("quality").map((each) => each.id)).toEqual([
      "purchasing",
    ]);
    expect(registry.integrationsOf("inventory")).toEqual([]);
    expect(registry.dependenciesOf("quality").map((each) => each.id)).toEqual([
      "inventory",
    ]);
  });

  it("the module others depend on may integrate with its dependent without an answer", () => {
    expect(
      problemsOf([
        contract("inventory", { integratesWith: ["production"] }),
        contract("production"),
      ]),
    ).toBe("");
  });

  it("an integration never becomes a dependency: each side activates alone", () => {
    const registry = createModuleRegistry([
      contract("inventory"),
      contract("purchasing", { integratesWith: ["quality"] }),
      contract("quality", { integratesWith: ["purchasing"] }),
    ]);
    expect(registry.dependentsOf("purchasing")).toEqual([]);
    expect(registry.dependentsOf("quality")).toEqual([]);
  });

  it.each([
    [
      "an integration the other side does not declare",
      [
        contract("inventory"),
        contract("purchasing", { integratesWith: ["quality"] }),
        contract("quality"),
      ],
      "neither declares it back nor depends on it",
    ],
    [
      "an integration with a module that is not registered",
      [
        contract("inventory"),
        contract("purchasing", { integratesWith: ["quality"] }),
      ],
      "which is not registered",
    ],
    [
      "an integration with an indirect dependency",
      [
        contract("inventory", { integratesWith: ["quality"] }),
        contract("production"),
        contract("quality", {
          dependsOn: ["production"],
          integratesWith: ["inventory"],
        }),
      ],
      "which it already depends on",
    ],
    [
      "a conflict only one side declares",
      [
        contract("inventory"),
        contract("purchasing", { conflictsWith: ["production"] }),
        contract("production"),
      ],
      "which does not declare it back",
    ],
    [
      "a conflict with a module that is not registered",
      [
        contract("inventory"),
        contract("purchasing", { conflictsWith: ["quality"] }),
      ],
      "which is not registered",
    ],
    [
      "a conflict between a module and what it needs indirectly",
      [
        contract("inventory"),
        contract("purchasing", { conflictsWith: ["quality"] }),
        contract("production", { dependsOn: ["purchasing"] }),
        contract("quality", {
          dependsOn: ["production"],
          conflictsWith: ["purchasing"],
        }),
      ],
      "but one depends on the other",
    ],
    [
      "a module whose dependencies conflict with each other",
      [
        contract("inventory"),
        contract("purchasing", { conflictsWith: ["production"] }),
        contract("production", { conflictsWith: ["purchasing"] }),
        contract("quality", { dependsOn: ["purchasing", "production"] }),
      ],
      "can never be active",
    ],
    [
      "an integration between modules that can never be active together",
      [
        contract("inventory"),
        contract("purchasing", { conflictsWith: ["production"] }),
        contract("production", {
          conflictsWith: ["purchasing"],
          integratesWith: ["quality"],
        }),
        contract("quality", {
          dependsOn: ["purchasing"],
          integratesWith: ["production"],
        }),
      ],
      "can never be active together",
    ],
  ])("%s is refused", (_, contracts, problem) => {
    expect(problemsOf(contracts)).toContain(problem);
  });

  it("a conflict declared by both sides is accepted and can be asked from each", () => {
    const registry = createModuleRegistry([
      contract("inventory"),
      contract("purchasing", { conflictsWith: ["production"] }),
      contract("production", { conflictsWith: ["purchasing"] }),
    ]);
    expect(registry.conflictsOf("purchasing").map((each) => each.id)).toEqual([
      "production",
    ]);
    expect(registry.conflictsOf("production").map((each) => each.id)).toEqual([
      "purchasing",
    ]);
  });
});
