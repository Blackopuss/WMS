import { describe, expect, it } from "vitest";

import { outsideLinks, parseArticleBody, parseInline } from "./format";

describe("article body", () => {
  it("splits paragraphs on blank lines and keeps line breaks inside", () => {
    const blocks = parseArticleBody("Uno\ndos\n\nTres");
    expect(blocks).toEqual([
      {
        kind: "paragraph",
        lines: [
          [{ kind: "text", text: "Uno" }],
          [{ kind: "text", text: "dos" }],
        ],
      },
      { kind: "paragraph", lines: [[{ kind: "text", text: "Tres" }]] },
    ]);
  });
  it("reads bullet and numbered lists", () => {
    const blocks = parseArticleBody("- uno\n- dos\n1. tres\n2) cuatro");
    expect(blocks.map((block) => block.kind)).toEqual(["bullets", "numbers"]);
    expect(blocks[0]).toEqual({
      kind: "bullets",
      items: [[{ kind: "text", text: "uno" }], [{ kind: "text", text: "dos" }]],
    });
  });
  it("turns only internal links into links", () => {
    expect(parseInline("Ve a [Soporte](/interno/soporte) ya")).toEqual([
      { kind: "text", text: "Ve a " },
      { kind: "link", text: "Soporte", href: "/interno/soporte" },
      { kind: "text", text: " ya" },
    ]);
    for (const href of [
      "https://evil.example",
      "//evil.example",
      "javascript:alert(1)",
      "/\\evil",
    ]) {
      expect(parseInline(`[x](${href})`)).toEqual([
        { kind: "text", text: `[x](${href})` },
      ]);
    }
  });
  it("keeps markup as text", () => {
    const blocks = parseArticleBody('<script>alert("x")</script>');
    expect(blocks).toEqual([
      {
        kind: "paragraph",
        lines: [[{ kind: "text", text: '<script>alert("x")</script>' }]],
      },
    ]);
  });
  it("lists links that do not stay in the application", () => {
    expect(
      outsideLinks("[a](/interno) [b](https://x.example) [c](//y.example)"),
    ).toEqual(["https://x.example", "//y.example"]);
  });
});
