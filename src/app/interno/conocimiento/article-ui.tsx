import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import {
  KB_STATUS_LABELS,
  parseArticleBody,
  type DiffLine,
  type InlinePart,
  type KbStatus,
} from "@/platform/knowledge";
import { cn } from "cn";

const STATUS_VARIANT: Record<KbStatus, "warning" | "success" | "outline"> = {
  DRAFT: "warning",
  PUBLISHED: "success",
  ARCHIVED: "outline",
};

export function KbStatusBadge({ status }: { status: KbStatus }) {
  return (
    <Badge variant={STATUS_VARIANT[status]}>{KB_STATUS_LABELS[status]}</Badge>
  );
}

function Inline({ parts }: { parts: InlinePart[] }) {
  return (
    <>
      {parts.map((part, index) =>
        part.kind === "link" ? (
          <Link
            key={index}
            href={part.href}
            prefetch={false}
            className="font-medium underline underline-offset-4"
          >
            {part.text}
          </Link>
        ) : (
          <span key={index}>{part.text}</span>
        ),
      )}
    </>
  );
}

export function ArticleBody({ body }: { body: string }) {
  const blocks = parseArticleBody(body);
  return (
    <div className="space-y-4 text-sm leading-relaxed [overflow-wrap:anywhere]">
      {blocks.map((block, index) => {
        if (block.kind === "paragraph") {
          return (
            <p key={index}>
              {block.lines.map((line, lineIndex) => (
                <span key={lineIndex}>
                  {lineIndex > 0 && <br />}
                  <Inline parts={line} />
                </span>
              ))}
            </p>
          );
        }
        const items = block.items.map((item, itemIndex) => (
          <li key={itemIndex}>
            <Inline parts={item} />
          </li>
        ));
        return block.kind === "bullets" ? (
          <ul key={index} className="list-disc space-y-1 pl-5">
            {items}
          </ul>
        ) : (
          <ol key={index} className="list-decimal space-y-1 pl-5">
            {items}
          </ol>
        );
      })}
    </div>
  );
}

const DIFF_SIGN: Record<DiffLine["kind"], string> = {
  same: " ",
  removed: "Quitado",
  added: "Agregado",
};

export function DiffView({ lines }: { lines: DiffLine[] }) {
  return (
    <ol className="divide-y overflow-hidden rounded-lg border font-mono text-sm">
      {lines.map((line, index) => (
        <li
          key={index}
          className={cn(
            "flex gap-3 px-3 py-1.5 [overflow-wrap:anywhere] whitespace-pre-wrap",
            line.kind === "added" && "bg-success/10",
            line.kind === "removed" && "bg-destructive/10",
          )}
        >
          <span className="w-20 shrink-0 font-sans text-muted-foreground">
            {line.kind === "same" ? (
              <span className="sr-only">Igual</span>
            ) : (
              DIFF_SIGN[line.kind]
            )}
          </span>
          <span className="min-w-0 flex-1">{line.text || " "}</span>
        </li>
      ))}
    </ol>
  );
}
