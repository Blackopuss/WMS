import { describe, expect, it } from "vitest";

import { DIFF_MAX_LINES, diffLines } from "./diff";

describe("line differences", () => {
  it("marks what stayed, what left and what arrived", () => {
    expect(diffLines("a\nb\nc", "a\nx\nc")).toEqual([
      { kind: "same", text: "a" },
      { kind: "removed", text: "b" },
      { kind: "added", text: "x" },
      { kind: "same", text: "c" },
    ]);
  });
  it("handles empty sides", () => {
    expect(diffLines("", "a")).toEqual([{ kind: "added", text: "a" }]);
    expect(diffLines("a", "")).toEqual([{ kind: "removed", text: "a" }]);
    expect(diffLines("", "")).toEqual([]);
  });
  it("rebuilds both texts", () => {
    const before = "uno\ndos\ntres\ncuatro";
    const after = "cero\nuno\ntres\ncuatro\ncinco";
    const lines = diffLines(before, after)!;
    expect(
      lines.filter((line) => line.kind !== "added").map((line) => line.text),
    ).toEqual(before.split("\n"));
    expect(
      lines.filter((line) => line.kind !== "removed").map((line) => line.text),
    ).toEqual(after.split("\n"));
  });
  it("gives up past the limit", () => {
    const long = Array.from({ length: DIFF_MAX_LINES + 1 }, (_, i) => `${i}`);
    expect(diffLines(long.join("\n"), "x")).toBeNull();
  });
});
