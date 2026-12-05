import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { afterAll, afterEach, describe, expect, it } from "vitest";

import * as registry from "@/modules/registry";
import { PERMISSIONS, ROLES, ROLE_PERMISSIONS } from "@/platform/authorization";
import { invalidateEntitlements } from "@/platform/entitlements";
import { db } from "@/server";

import { SCHEMA_PATH } from "../../scripts/data-model.mjs";
import {
  MODULE_EXPORTS,
  MODULE_IDS,
  companyWith,
  guardedServices,
} from "../setup/modules";
import { ROOT, sourceFiles } from "./source-scan";

const FOLDER = path.join(ROOT, "tests/modularity/baseline");
const WRITING = process.env.WRITE_MODULARITY_BASELINE === "1";

function recorded(name: string): string[] {
  return readFileSync(path.join(FOLDER, `${name}.txt`), "utf8")
    .split("\n")
    .filter((line) => line !== "");
}

function compare(name: string, current: readonly string[]) {
  const sorted = [...new Set(current)].sort();
  if (WRITING) {
    mkdirSync(FOLDER, { recursive: true });
    writeFileSync(path.join(FOLDER, `${name}.txt`), `${sorted.join("\n")}\n`);
    return;
  }
  const present = new Set(sorted);
  const missing = recorded(name).filter((line) => !present.has(line));
  expect(missing, `${name}: recorded and no longer there`).toEqual([]);
}

afterEach(() => invalidateEntitlements());
afterAll(() => db.$disconnect());

describe("nothing recorded before the reorganization disappears", () => {
  it("what each module exports", () => {
    const lines = Object.entries({ ...MODULE_EXPORTS, registry }).flatMap(
      ([moduleId, exported]) =>
        Object.keys(exported).map((name) => `${moduleId}\t${name}`),
    );
    compare("exports", lines);
  });

  it("screens, actions and route handlers", () => {
    const lines = sourceFiles()
      .filter(
        (source) =>
          source.area === "app" &&
          /\/(page\.tsx|route\.ts|actions\.ts)$/.test(source.file),
      )
      .map((source) => source.file);
    compare("routes", lines);
  });

  it("permissions and what each role is granted", () => {
    compare("permissions", PERMISSIONS);
    compare(
      "role-permissions",
      ROLES.flatMap((role) =>
        ROLE_PERMISSIONS[role].map((permission) => `${role}\t${permission}`),
      ),
    );
  });

  it("tables of the schema", () => {
    const schema = readFileSync(SCHEMA_PATH, "utf8");
    const lines = [
      ...schema.matchAll(/^model\s+(\w+)\s*\{([\s\S]*?)^\}/gm),
    ].map(
      ([, model, body]) =>
        `${model}\t${/@@map\("([^"]+)"\)/.exec(body!)?.[1] ?? model}`,
    );
    compare("tables", lines);
  });

  it("services that refuse a company without their module", async () => {
    const actor = await companyWith([]);
    const lines: string[] = [];
    for (const id of MODULE_IDS) {
      for (const name of await guardedServices(id, actor)) {
        lines.push(`${id}\t${name}`);
      }
    }
    compare("guarded-services", lines);
  }, 300_000);
});
