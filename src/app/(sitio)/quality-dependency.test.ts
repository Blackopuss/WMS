import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const SITE = path.join(process.cwd(), "src/app/(sitio)");

const pages = [
  "page.tsx",
  "precios/page.tsx",
  "precios/price-calculator.tsx",
  "funciones/page.tsx",
];

const read = (file: string) => readFileSync(path.join(SITE, file), "utf8");

describe("the public site after MOD-C1 (ADR 0110, D-5)", () => {
  it("no page outside the terms says Calidad needs Producción", () => {
    for (const file of pages) {
      expect(read(file), file).not.toMatch(
        /junto con Producción|con Producción\)|Requiere Producción|requires: "production"/,
      );
    }
  });

  it("the terms page keeps its text, which MOD-C1 does not change (D-5b)", () => {
    expect(read("terminos/page.tsx")).toMatch(
      /opcional, solo junto con\s+Producción/,
    );
  });
});
