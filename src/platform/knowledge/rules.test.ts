import { describe, expect, it } from "vitest";

import {
  articleKeyBase,
  articleKeyCandidate,
  likeLiteral,
  searchWords,
} from "./rules";

describe("article keys", () => {
  it("come from the title, without accents, spaces or symbols", () => {
    expect(articleKeyBase("Restablecer el PIN de una terminal")).toBe(
      "restablecer-el-pin-de-una-terminal",
    );
    expect(articleKeyBase("¿Por qué no se libera el pedido?")).toBe(
      "por-que-no-se-libera-el-pedido",
    );
    expect(articleKeyBase("Año  ñandú")).toBe("ano-nandu");
  });
  it("fall back to a word when the title has nothing usable", () => {
    expect(articleKeyBase("¡¿!")).toBe("articulo");
    expect(articleKeyBase("ab")).toBe("articulo");
  });
  it("stay within the limit and end on a whole word", () => {
    const key = articleKeyBase("palabra ".repeat(40));
    expect(key.length).toBeLessThanOrEqual(76);
    expect(key.endsWith("-")).toBe(false);
    expect(key.endsWith("palabra")).toBe(true);
    expect(articleKeyCandidate(key, 20).length).toBeLessThanOrEqual(80);
  });
  it("add a number after the first attempt", () => {
    expect(articleKeyCandidate("base", 1)).toBe("base");
    expect(articleKeyCandidate("base", 2)).toBe("base-2");
  });
});

describe("search words", () => {
  it("split, trim, drop repeats and cap the count", () => {
    expect(searchWords("  pin   pin terminal ")).toEqual(["pin", "terminal"]);
    expect(searchWords("a b c d e f g h")).toHaveLength(6);
    expect(searchWords("")).toEqual([]);
    expect(searchWords("x".repeat(500))[0]!.length).toBe(100);
  });
  it("escape the wildcards of LIKE", () => {
    expect(likeLiteral("50%_off\\x")).toBe("50\\%\\_off\\\\x");
  });
});
