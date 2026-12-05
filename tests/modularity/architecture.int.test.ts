import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { moduleRegistry } from "@/modules/registry";

import {
  CORE_AREAS_WITH_UNSCOPED_DB_E57,
  CORE_CYCLE_E23,
  CORE_MUTUAL_PAIRS,
  FILES_NAMING_MODULE_PERMISSIONS,
  LINKS_GATED_BY_THEIR_PAGE,
  COUPLINGS_WITHOUT_DECLARED_RELATION,
  TABLE_EXCEPTIONS,
} from "./exceptions";
import { MODULE_ROUTE_PREFIXES, ownerOfRoute } from "./routes";
import {
  MODULE_PERMISSION,
  areaGraph,
  cycles,
  importEdges,
  modelAccesses,
  mutualPairs,
  sourceFiles,
  type ModelAccess,
} from "./source-scan";

const moduleIds = moduleRegistry.all.map((contract) => contract.id);
const moduleOfArea = (area: string) =>
  area.startsWith("modules/") ? area.slice("modules/".length) : null;
const dependenciesOf = (id: string) =>
  moduleRegistry.dependenciesOf(id).map((contract) => contract.id);

const keyOf = (row: { file: string; model: string; kind: string }) =>
  `${row.file} ${row.model} ${row.kind}`;

function breaksTheRule(access: ModelAccess): boolean {
  const owner = moduleOfArea(access.owner);
  const actor = moduleOfArea(access.area);
  if (access.area.startsWith("platform/")) return owner !== null;
  if (actor === "registry") return owner !== null;
  if (actor !== null) {
    if (owner === null || owner === actor) return false;
    if (access.kind !== "read") return true;
    return !dependenciesOf(actor).includes(owner);
  }
  return true;
}

const withoutComments = (text: string) =>
  text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

const gateOf = (moduleId: string) =>
  new RegExp(
    `(moduleState|hasModule)\\("${moduleId}"\\)|"${moduleId}\\.[a-z_]+\\.[a-z_]+"`,
  );

describe("tables: who reads, locks and writes what", () => {
  it("the scanner knows the modules of the registry", () => {
    expect(moduleIds.sort()).toEqual(
      ["inventory", "production", "purchasing", "quality"].sort(),
    );
  });

  it("only the listed exceptions cross the borders between core and modules", () => {
    const found = modelAccesses().filter(breaksTheRule).map(keyOf).sort();
    const listed = TABLE_EXCEPTIONS.map(keyOf).sort();
    expect(found).toEqual(listed);
  });

  it("a module touches the tables of another only when the two declare a relation, except the couplings already listed", () => {
    const related = (from: string, to: string) =>
      dependenciesOf(from).includes(to) ||
      moduleRegistry.integrationsOf(from).some((each) => each.id === to) ||
      moduleRegistry.integrationsOf(to).some((each) => each.id === from);
    const found = new Set<string>();
    for (const access of modelAccesses()) {
      const owner = moduleOfArea(access.owner);
      const actor = moduleOfArea(access.area);
      if (owner === null || actor === null || actor === "registry") continue;
      if (owner !== actor && !related(actor, owner)) {
        found.add(`${actor} -> ${owner}`);
      }
    }
    expect([...found].sort()).toEqual(
      Object.keys(COUPLINGS_WITHOUT_DECLARED_RELATION).sort(),
    );
  });

  it("every listed exception carries its number", () => {
    for (const exception of TABLE_EXCEPTIONS) {
      expect(exception.id, keyOf(exception)).toMatch(/^E-\d{2}$/);
    }
    expect(new Set(TABLE_EXCEPTIONS.map(keyOf)).size).toBe(
      TABLE_EXCEPTIONS.length,
    );
  });

  it("screens, components, lib and server code never name a table", () => {
    const outside = modelAccesses().filter(
      (access) =>
        !access.area.startsWith("platform/") &&
        !access.area.startsWith("modules/"),
    );
    expect(outside.map(keyOf)).toEqual([]);
  });
});

describe("imports between areas", () => {
  it("a module imports only the modules it depends on", () => {
    const found = new Set<string>();
    for (const edge of importEdges()) {
      const from = moduleOfArea(edge.from);
      const to = moduleOfArea(edge.to);
      if (from === null || to === null || from === "registry") continue;
      if (to === "registry" || !dependenciesOf(from).includes(to)) {
        found.add(`${from} -> ${to}`);
      }
    }
    expect([...found]).toEqual([]);
  });

  it("the core imports no module, and lib, server and components import neither", () => {
    const shared = ["lib", "server", "components"];
    const found = importEdges().filter(
      (edge) =>
        (edge.from.startsWith("platform/") && edge.to.startsWith("modules/")) ||
        (shared.includes(edge.from) &&
          (edge.to.startsWith("modules/") ||
            edge.to.startsWith("platform/") ||
            edge.to === "app")),
    );
    expect(found.map((edge) => `${edge.file} -> ${edge.to}`)).toEqual([]);
  });

  it("no module is imported by a file other than its index", () => {
    const deep = /from\s+["']@\/(modules|platform)\/[a-z-]+\/[^"']+["']/;
    const found = sourceFiles().filter((source) => {
      for (const match of source.text.matchAll(new RegExp(deep, "g"))) {
        const target = match[0].split(/["']/)[1]!.replace("@/", "");
        const targetArea = target.split("/").slice(0, 2).join("/");
        if (targetArea !== source.area) return true;
      }
      return false;
    });
    expect(found.map((source) => source.file)).toEqual([]);
  });

  it("the cycle among core areas is the recorded one", () => {
    const graph = areaGraph("platform/");
    expect(cycles(graph)).toEqual([[...CORE_CYCLE_E23].sort()]);
    expect(mutualPairs(graph)).toEqual(Object.keys(CORE_MUTUAL_PAIRS).sort());
  });
});

describe("the core naming modules", () => {
  it("only the listed files of the core name permissions of a module", () => {
    const found = sourceFiles()
      .filter(
        (source) =>
          (source.area.startsWith("platform/") ||
            ["components", "lib", "server"].includes(source.area)) &&
          MODULE_PERMISSION.test(withoutComments(source.text)),
      )
      .map((source) => source.file);
    expect(found).toEqual(Object.keys(FILES_NAMING_MODULE_PERMISSIONS).sort());
  });

  it("only the listed core areas use the client without a company", () => {
    const unscoped = /import\s*\{[^}]*\bdb\b[^}]*\}\s*from\s*["']@\/server["']/;
    const found = new Set(
      sourceFiles()
        .filter(
          (source) =>
            source.area.startsWith("platform/") && unscoped.test(source.text),
        )
        .map((source) => source.area),
    );
    expect([...found].sort()).toEqual([...CORE_AREAS_WITH_UNSCOPED_DB_E57]);
  });

  it("no module uses the client without a company", () => {
    const unscoped = /import\s*\{[^}]*\bdb\b[^}]*\}\s*from\s*["']@\/server["']/;
    const found = sourceFiles().filter(
      (source) =>
        source.area.startsWith("modules/") && unscoped.test(source.text),
    );
    expect(found.map((source) => source.file)).toEqual([]);
  });
});

describe("routes and their owner", () => {
  const routes = sourceFiles().filter(
    (source) =>
      source.area === "app" && /\/(page\.tsx|route\.ts)$/.test(source.file),
  );
  const relative = (file: string) =>
    path.posix.dirname(file.replace("src/app/", ""));
  const byFile = new Map(sourceFiles().map((source) => [source.file, source]));

  function withLocalImports(file: string): string {
    const source = byFile.get(file)!;
    const texts = [source.text];
    for (const match of source.text.matchAll(/from\s+["'](\.[^"']+)["']/g)) {
      const base = path.posix.join(path.posix.dirname(file), match[1]!);
      for (const candidate of [`${base}.tsx`, `${base}.ts`]) {
        const found = byFile.get(candidate);
        if (found) texts.push(found.text);
      }
    }
    return texts.join("\n");
  }

  it("every screen and route handler has an owner", () => {
    const orphans = routes
      .filter((route) => ownerOfRoute(relative(route.file)) === null)
      .map((route) => route.file);
    expect(orphans).toEqual([]);
  });

  it("a screen of a module checks its module or one of its permissions", () => {
    const unchecked = routes
      .filter((route) => route.file.endsWith("/page.tsx"))
      .filter((route) => {
        const owner = ownerOfRoute(relative(route.file));
        if (owner === null || !moduleIds.includes(owner)) return false;
        return !gateOf(owner).test(withLocalImports(route.file));
      })
      .map((route) => route.file);
    expect(unchecked).toEqual([]);
  });

  it("a link to a route of another module sits next to a check of that module", () => {
    const found: string[] = [];
    for (const source of sourceFiles()) {
      if (source.area !== "app" && source.area !== "components") continue;
      const here =
        source.area === "app" ? ownerOfRoute(relative(source.file)) : null;
      for (const [prefix, owner] of Object.entries(MODULE_ROUTE_PREFIXES)) {
        if (here === owner) continue;
        const link = new RegExp(`["'\`]${prefix}(/|["'\`?])`);
        if (!link.test(source.text)) continue;
        if (gateOf(owner).test(source.text)) continue;
        if (LINKS_GATED_BY_THEIR_PAGE[source.file] === owner) continue;
        found.push(`${source.file} -> ${prefix}`);
      }
    }
    expect(found).toEqual([]);
  });
});

describe("processes outside the web application", () => {
  it("a script that uses a module loads the registry first, so rights are never evaluated without the dependencies", () => {
    const late: string[] = [];
    for (const name of readdirSync("scripts")) {
      if (!name.endsWith(".mts")) continue;
      const text = readFileSync(path.join("scripts", name), "utf8");
      const firstModule = text.search(
        /["']@\/modules\/(?!registry["'/])[a-z-]+["']/,
      );
      if (firstModule === -1) continue;
      const registry = text.search(/["']@\/modules\/registry["']/);
      if (registry === -1 || registry > firstModule) late.push(name);
    }
    expect(late).toEqual([]);
  });

  it("the server loads the registry when it starts", () => {
    const text = readFileSync("src/instrumentation.ts", "utf8");
    expect(text).toMatch(
      /export async function register\(\)[\s\S]*import\("@\/modules\/registry"\)/,
    );
  });
});
