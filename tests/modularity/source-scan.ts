import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

import { AREAS, SCHEMA_PATH, parseSchema } from "../../scripts/data-model.mjs";

export const ROOT = path.dirname(path.dirname(SCHEMA_PATH));

export type SourceFile = { file: string; area: string; text: string };

const SOURCE = /\.(ts|tsx)$/;
const TEST = /\.test\.tsx?$/;

function walk(directory: string, found: string[]): string[] {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "generated") walk(full, found);
    } else if (SOURCE.test(entry.name) && !TEST.test(entry.name)) {
      found.push(full);
    }
  }
  return found;
}

export function areaOfFile(file: string): string {
  const parts = file.split("/");
  if (parts[1] === "platform" || parts[1] === "modules") {
    return `${parts[1]}/${parts[2]}`;
  }
  return parts[1] ?? "";
}

let cached: SourceFile[] | null = null;

export function sourceFiles(): SourceFile[] {
  if (cached) return cached;
  cached = walk(path.join(ROOT, "src"), [])
    .map((full) => {
      const file = path.relative(ROOT, full).split(path.sep).join("/");
      return { file, area: areaOfFile(file), text: readFileSync(full, "utf8") };
    })
    .sort((a, b) => a.file.localeCompare(b.file));
  return cached;
}

export type ImportEdge = { from: string; to: string; file: string };

const STATIC_IMPORT = /from\s+["'](@\/[^"']+)["']/g;
const DYNAMIC_IMPORT = /import\(\s*["'](@\/[^"']+)["']\s*\)/g;

function areaOfSpecifier(specifier: string): string {
  const parts = specifier.replace("@/", "").split("/");
  if (parts[0] === "platform" || parts[0] === "modules") {
    return `${parts[0]}/${parts[1]}`;
  }
  return parts[0] ?? "";
}

export function importEdges(): ImportEdge[] {
  const edges: ImportEdge[] = [];
  for (const source of sourceFiles()) {
    for (const pattern of [STATIC_IMPORT, DYNAMIC_IMPORT]) {
      for (const match of source.text.matchAll(pattern)) {
        const to = areaOfSpecifier(match[1]!);
        if (to !== source.area) {
          edges.push({ from: source.area, to, file: source.file });
        }
      }
    }
  }
  return edges;
}

export function areaGraph(prefix: string): Map<string, Set<string>> {
  const graph = new Map<string, Set<string>>();
  for (const edge of importEdges()) {
    if (!edge.from.startsWith(prefix) || !edge.to.startsWith(prefix)) continue;
    if (!graph.has(edge.from)) graph.set(edge.from, new Set());
    if (!graph.has(edge.to)) graph.set(edge.to, new Set());
    graph.get(edge.from)!.add(edge.to);
  }
  return graph;
}

export function mutualPairs(graph: Map<string, Set<string>>): string[] {
  const pairs: string[] = [];
  for (const [from, targets] of graph) {
    for (const to of targets) {
      if (from < to && graph.get(to)?.has(from))
        pairs.push(`${from} <-> ${to}`);
    }
  }
  return pairs.sort();
}

export function cycles(graph: Map<string, Set<string>>): string[][] {
  let counter = 0;
  const index = new Map<string, number>();
  const low = new Map<string, number>();
  const stack: string[] = [];
  const onStack = new Set<string>();
  const found: string[][] = [];
  const visit = (node: string) => {
    index.set(node, counter);
    low.set(node, counter);
    counter += 1;
    stack.push(node);
    onStack.add(node);
    for (const next of graph.get(node) ?? []) {
      if (!index.has(next)) {
        visit(next);
        low.set(node, Math.min(low.get(node)!, low.get(next)!));
      } else if (onStack.has(next)) {
        low.set(node, Math.min(low.get(node)!, index.get(next)!));
      }
    }
    if (low.get(node) === index.get(node)) {
      const group: string[] = [];
      let member = "";
      do {
        member = stack.pop()!;
        onStack.delete(member);
        group.push(member);
      } while (member !== node);
      if (group.length > 1) found.push(group.sort());
    }
  };
  for (const node of graph.keys()) if (!index.has(node)) visit(node);
  return found.sort((a, b) => a.join().localeCompare(b.join()));
}

const MODULE_AREAS: Record<string, string> = {
  warehouse: "modules/warehouse",
  analytics: "modules/analytics",
  purchasing: "modules/purchasing",
  production: "modules/production",
  quality: "modules/quality",
};

const ownerOfArea = (id: string) =>
  id.startsWith("inventory-")
    ? "modules/inventory"
    : (MODULE_AREAS[id] ?? `platform/${id}`);

const accessorOf = (model: string) => model[0]!.toLowerCase() + model.slice(1);

export const MODEL_OWNERS: ReadonlyMap<string, string> = new Map(
  AREAS.flatMap((area) =>
    area.models.map(
      (model) => [accessorOf(model), ownerOfArea(area.id)] as const,
    ),
  ),
);

export type AccessKind = "read" | "write" | "lock";
export type ModelAccess = {
  file: string;
  area: string;
  model: string;
  owner: string;
  kind: AccessKind;
};

const READS = [
  "findMany",
  "findFirst",
  "findUnique",
  "findUniqueOrThrow",
  "findFirstOrThrow",
  "count",
  "groupBy",
  "aggregate",
];
const WRITES = [
  "create",
  "createMany",
  "update",
  "updateMany",
  "upsert",
  "delete",
  "deleteMany",
];
const CALL = new RegExp(
  `\\.([a-zA-Z]+)\\.(${[...READS, ...WRITES].join("|")})\\(`,
  "g",
);
const LOCK = /lockRows\(\s*\w+,\s*"([a-zA-Z]+)"/g;

export function modelAccesses(): ModelAccess[] {
  const seen = new Map<string, ModelAccess>();
  const note = (source: SourceFile, model: string, kind: AccessKind) => {
    const owner = MODEL_OWNERS.get(model);
    if (!owner) return;
    const key = `${source.file}|${model}|${kind}`;
    if (!seen.has(key)) {
      seen.set(key, {
        file: source.file,
        area: source.area,
        model,
        owner,
        kind,
      });
    }
  };
  for (const source of sourceFiles()) {
    for (const match of source.text.matchAll(CALL)) {
      note(source, match[1]!, WRITES.includes(match[2]!) ? "write" : "read");
    }
    for (const match of source.text.matchAll(LOCK)) {
      note(source, match[1]!, "lock");
    }
  }
  return [...seen.values()];
}

export const MODULE_PERMISSION =
  /"(inventory|warehouse|analytics|purchasing|production|quality)\.[a-z_]+\.[a-z_]+"/;

export function filesMatching(
  pattern: RegExp,
  inside: (source: SourceFile) => boolean,
): string[] {
  return sourceFiles()
    .filter((source) => inside(source) && pattern.test(source.text))
    .map((source) => source.file);
}

type SchemaModel = {
  name: string;
  table: string;
  fields: { name: string; type: string }[];
};

let schemaModels: SchemaModel[] | null = null;

function modelsOfSchema(): SchemaModel[] {
  schemaModels ??= (
    parseSchema(readFileSync(SCHEMA_PATH, "utf8")) as { models: SchemaModel[] }
  ).models;
  return schemaModels;
}

export function relationsInto(owner: string): {
  fields: ReadonlySet<string>;
  tables: ReadonlySet<string>;
} {
  const models = modelsOfSchema();
  const ownerOf = (model: string) => MODEL_OWNERS.get(accessorOf(model));
  const owned = new Set(
    models.filter((model) => ownerOf(model.name) === owner).map((m) => m.name),
  );
  const fields = new Set<string>();
  for (const model of models) {
    if (owned.has(model.name)) continue;
    for (const field of model.fields) {
      if (owned.has(field.type)) fields.add(field.name);
    }
  }
  const tables = new Set(
    models.filter((model) => owned.has(model.name)).map((m) => m.table),
  );
  return { fields, tables };
}

export function reachesInto(
  text: string,
  into: { fields: ReadonlySet<string>; tables: ReadonlySet<string> },
): string[] {
  const found: string[] = [];
  for (const field of into.fields) {
    if (new RegExp(`\\b${field}\\s*:`).test(text)) {
      found.push(`relation ${field}`);
    }
  }
  if (/\$(query|execute)Raw/.test(text)) {
    for (const table of into.tables) {
      if (new RegExp(`\\b${table}\\b`).test(text)) {
        found.push(`sql ${table}`);
      }
    }
  }
  return found.sort();
}

export function importsOf(text: string, area: string): string[] {
  const found = new Set<string>();
  const patterns = [
    STATIC_IMPORT,
    DYNAMIC_IMPORT,
    /import\s+["'](@\/[^"']+)["']/g,
  ];
  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      if (areaOfSpecifier(match[1]!) === area) found.add(match[1]!);
    }
  }
  return [...found].sort();
}
