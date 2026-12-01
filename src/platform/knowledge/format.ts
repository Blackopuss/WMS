import { isInternalHref } from "@/lib";

export type InlinePart =
  { kind: "text"; text: string } | { kind: "link"; text: string; href: string };

export type ArticleBlock =
  | { kind: "paragraph"; lines: InlinePart[][] }
  | { kind: "bullets"; items: InlinePart[][] }
  | { kind: "numbers"; items: InlinePart[][] };

const LINK = /\[([^\]\n]{1,200})\]\(([^)\s]{1,300})\)/g;
const BULLET = /^\s*[-*]\s+(.*)$/;
const NUMBER = /^\s*\d{1,3}[.)]\s+(.*)$/;

export function parseInline(line: string): InlinePart[] {
  const parts: InlinePart[] = [];
  let last = 0;
  for (const match of line.matchAll(LINK)) {
    const start = match.index ?? 0;
    const [whole, text, href] = match as unknown as [string, string, string];
    if (!isInternalHref(href)) continue;
    if (start > last)
      parts.push({ kind: "text", text: line.slice(last, start) });
    parts.push({ kind: "link", text, href });
    last = start + whole.length;
  }
  if (last < line.length) parts.push({ kind: "text", text: line.slice(last) });
  return parts;
}

export function parseArticleBody(body: string): ArticleBlock[] {
  const blocks: ArticleBlock[] = [];
  const lines = String(body ?? "")
    .replace(/\r\n?/g, "\n")
    .split("\n");
  let current: ArticleBlock | null = null;
  const close = () => {
    if (current) blocks.push(current);
    current = null;
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (line.trim() === "") {
      close();
      continue;
    }
    const bullet = BULLET.exec(line);
    const numbered = bullet ? null : NUMBER.exec(line);
    if (bullet) {
      if (current?.kind !== "bullets") {
        close();
        current = { kind: "bullets", items: [] };
      }
      current.items.push(parseInline(bullet[1]!));
    } else if (numbered) {
      if (current?.kind !== "numbers") {
        close();
        current = { kind: "numbers", items: [] };
      }
      current.items.push(parseInline(numbered[1]!));
    } else {
      if (current?.kind !== "paragraph") {
        close();
        current = { kind: "paragraph", lines: [] };
      }
      current.lines.push(parseInline(line.trim()));
    }
  }
  close();
  return blocks;
}

export function outsideLinks(body: string): string[] {
  const found: string[] = [];
  for (const match of String(body ?? "").matchAll(LINK)) {
    const href = match[2]!;
    if (!isInternalHref(href)) found.push(href);
  }
  return found;
}
