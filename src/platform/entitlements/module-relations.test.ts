import { describe, expect, it } from "vitest";

import {
  declareModuleDependencies,
  effectiveModuleStates,
  moduleDependencies,
  ModuleDependenciesNotDeclaredError,
} from "./module-relations";

const graph = (edges: Record<string, string[]>) => {
  const closure = (id: string, seen = new Set<string>()): string[] => {
    for (const each of edges[id] ?? []) {
      if (!seen.has(each)) {
        seen.add(each);
        closure(each, seen);
      }
    }
    return [...seen];
  };
  return {
    all: Object.keys(edges).map((id) => ({ id })),
    dependenciesOf: (id: string) => closure(id).map((each) => ({ id: each })),
  };
};

const chain = graph({ base: [], middle: ["base"], top: ["middle"], side: [] });

const states = (active: string[], readOnly: string[] = []) => {
  const restore = declareModuleDependencies(chain);
  try {
    const result = effectiveModuleStates(
      { active: new Set(active), readOnly: new Set(readOnly) },
      moduleDependencies(),
    );
    return {
      modules: [...result.modules].sort(),
      readOnly: [...result.readOnlyModules].sort(),
      waitingFor: Object.fromEntries(result.waitingFor),
    };
  } finally {
    restore();
  }
};

describe("effective state of a module", () => {
  it("without a declared graph nothing is evaluated: it throws", () => {
    expect(() => moduleDependencies()).toThrow(
      ModuleDependenciesNotDeclaredError,
    );
    const restore = declareModuleDependencies(chain);
    expect(moduleDependencies().get("top")).toEqual(["middle", "base"]);
    restore();
    expect(() => moduleDependencies()).toThrow(
      ModuleDependenciesNotDeclaredError,
    );
  });

  it("a source that only gives direct dependencies is completed when declared", () => {
    const direct = {
      all: [{ id: "base" }, { id: "middle" }, { id: "top" }],
      dependenciesOf: (id: string) =>
        ({ base: [], middle: ["base"], top: ["middle"] })[id]!.map((each) => ({
          id: each,
        })),
    };
    const restore = declareModuleDependencies(direct);
    try {
      expect(moduleDependencies().get("top")).toEqual(["middle", "base"]);
      const result = effectiveModuleStates(
        { active: new Set(["middle", "top"]), readOnly: new Set(["base"]) },
        moduleDependencies(),
      );
      expect([...result.modules]).toEqual([]);
      expect([...result.readOnlyModules].sort()).toEqual([
        "base",
        "middle",
        "top",
      ]);
    } finally {
      restore();
    }
  });

  it("everything in force stays active", () => {
    expect(states(["base", "middle", "top", "side"])).toEqual({
      modules: ["base", "middle", "side", "top"],
      readOnly: [],
      waitingFor: {},
    });
  });

  it("a direct dependency that ended leaves the dependent in read-only", () => {
    expect(states(["base", "top"], ["middle"])).toEqual({
      modules: ["base"],
      readOnly: ["middle", "top"],
      waitingFor: { top: ["middle"] },
    });
  });

  it("an indirect dependency that ended reaches the whole chain", () => {
    expect(states(["middle", "top", "side"], ["base"])).toEqual({
      modules: ["side"],
      readOnly: ["base", "middle", "top"],
      waitingFor: { middle: ["base"], top: ["base"] },
    });
  });

  it("a dependency that was never granted counts as missing", () => {
    expect(states(["top"])).toEqual({
      modules: [],
      readOnly: ["top"],
      waitingFor: { top: ["middle", "base"] },
    });
  });

  it("a module that ended stays in read-only and waits for nothing", () => {
    expect(states(["base", "middle"], ["top"])).toEqual({
      modules: ["base", "middle"],
      readOnly: ["top"],
      waitingFor: {},
    });
  });

  it("a right the graph does not know keeps its own state", () => {
    expect(states(["unknown"], ["base"])).toEqual({
      modules: ["unknown"],
      readOnly: ["base"],
      waitingFor: {},
    });
  });

  it("holds for every subset of a chain: active exactly when it and all it needs are in force", () => {
    const ids = ["base", "middle", "top", "side"];
    const needs: Record<string, string[]> = {
      base: [],
      middle: ["base"],
      top: ["middle", "base"],
      side: [],
    };
    for (let mask = 0; mask < 1 << ids.length; mask += 1) {
      const active = ids.filter((_, position) => mask & (1 << position));
      const result = states(active);
      for (const id of ids) {
        const expected =
          active.includes(id) &&
          needs[id]!.every((each) => active.includes(each));
        expect(result.modules.includes(id), `${active.join()}:${id}`).toBe(
          expected,
        );
        expect(result.readOnly.includes(id), `${active.join()}:${id}`).toBe(
          active.includes(id) && !expected,
        );
      }
    }
  });
});
