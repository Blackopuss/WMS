export type ModuleDependencies = ReadonlyMap<string, readonly string[]>;

export type ModuleDependencySource = {
  all: readonly { id: string }[];
  dependenciesOf(id: string): readonly { id: string }[];
};

type Store = { dependencies: ModuleDependencies | null };

const STORE_KEY = Symbol.for("waresys.module-dependencies");

function store(): Store {
  const holder = globalThis as { [STORE_KEY]?: Store };
  holder[STORE_KEY] ??= { dependencies: null };
  return holder[STORE_KEY];
}

export class ModuleDependenciesNotDeclaredError extends Error {
  constructor() {
    super(
      "Module dependencies were not declared in this process: load @/modules/registry before reading entitlements.",
    );
    this.name = "ModuleDependenciesNotDeclaredError";
  }
}

export function declareModuleDependencies(
  source: ModuleDependencySource,
): () => void {
  const direct = new Map<string, readonly string[]>();
  for (const { id } of source.all) {
    direct.set(
      id,
      source.dependenciesOf(id).map((each) => each.id),
    );
  }
  const declared = new Map<string, readonly string[]>();
  for (const id of direct.keys()) {
    const reached = new Set<string>();
    const pending = [...(direct.get(id) ?? [])];
    while (pending.length > 0) {
      const next = pending.shift()!;
      if (next === id || reached.has(next)) continue;
      reached.add(next);
      pending.push(...(direct.get(next) ?? []));
    }
    declared.set(id, Object.freeze([...reached]));
  }
  const holder = store();
  const previous = holder.dependencies;
  holder.dependencies = declared;
  return () => {
    holder.dependencies = previous;
  };
}

export function moduleDependencies(): ModuleDependencies {
  const { dependencies } = store();
  if (dependencies === null) throw new ModuleDependenciesNotDeclaredError();
  return dependencies;
}

export type RawModuleStates = {
  active: ReadonlySet<string>;
  readOnly: ReadonlySet<string>;
};

export type EffectiveModuleStates = {
  modules: Set<string>;
  readOnlyModules: Set<string>;
  waitingFor: Map<string, readonly string[]>;
};

export function effectiveModuleStates(
  raw: RawModuleStates,
  dependencies: ModuleDependencies,
): EffectiveModuleStates {
  const modules = new Set<string>();
  const readOnlyModules = new Set<string>(raw.readOnly);
  const waitingFor = new Map<string, readonly string[]>();
  for (const moduleId of raw.active) {
    const missing = (dependencies.get(moduleId) ?? []).filter(
      (dependency) => !raw.active.has(dependency),
    );
    if (missing.length === 0) {
      modules.add(moduleId);
    } else {
      readOnlyModules.add(moduleId);
      waitingFor.set(moduleId, missing);
    }
  }
  return { modules, readOnlyModules, waitingFor };
}
