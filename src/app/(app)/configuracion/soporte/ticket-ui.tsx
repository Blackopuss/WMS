import { ImageIcon, LockKeyhole } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { formatDateTime } from "@/lib";
import {
  SUPPORT_ATTACHMENT_SCAN_LABELS,
  SUPPORT_TICKET_PRIORITY_SHORT,
  SUPPORT_TICKET_STATUS_LABELS,
  type SupportAttachmentScan,
  type SupportTicketPriority,
  type SupportTicketStatus,
} from "@/platform/support";

const STATUS_VARIANT: Record<
  SupportTicketStatus,
  "warning" | "default" | "secondary" | "success" | "outline"
> = {
  OPEN: "warning",
  IN_REVIEW: "default",
  IN_PROGRESS: "default",
  WAITING_CUSTOMER: "outline",
  RESOLVED: "success",
  CLOSED: "secondary",
};

export function TicketStatusBadge({ status }: { status: SupportTicketStatus }) {
  return (
    <Badge variant={STATUS_VARIANT[status]}>
      {SUPPORT_TICKET_STATUS_LABELS[status]}
    </Badge>
  );
}

export function TicketPriorityBadge({
  priority,
}: {
  priority: SupportTicketPriority;
}) {
  return (
    <Badge variant={priority === "P1" ? "destructive" : "outline"}>
      {SUPPORT_TICKET_PRIORITY_SHORT[priority]}
    </Badge>
  );
}

export type ThreadMessage = {
  id: string;
  side: "CLIENT" | "STAFF";
  internal?: boolean;
  authorName: string;
  body: string;
  createdAt: Date;
  attachments: {
    id: string;
    name: string;
    size: number;
    scanStatus: SupportAttachmentScan;
  }[];
};

function sizeText(bytes: number): string {
  return bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function TicketThread({
  messages,
  timeZone,
  ownSide,
}: {
  messages: ThreadMessage[];
  timeZone?: string;
  ownSide: "CLIENT" | "STAFF";
}) {
  return (
    <ol className="space-y-3">
      {messages.map((message) => (
        <li
          key={message.id}
          className={`rounded-xl border p-4 sm:p-5 ${
            message.internal
              ? "border-dashed border-warning bg-warning/10"
              : message.side === ownSide
                ? "bg-card"
                : "bg-muted/50"
          }`}
        >
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
            <span className="font-medium [overflow-wrap:anywhere]">
              {message.authorName}
            </span>
            {message.internal && (
              <Badge variant="warning">
                <LockKeyhole aria-hidden="true" />
                Nota interna: la empresa no la ve
              </Badge>
            )}
            <time
              dateTime={message.createdAt.toISOString()}
              className="text-muted-foreground"
            >
              {formatDateTime(message.createdAt, timeZone)}
            </time>
          </p>
          <p className="mt-2 text-sm [overflow-wrap:anywhere] whitespace-pre-wrap">
            {message.body}
          </p>
          {message.attachments.length > 0 && (
            <ul className="mt-3 space-y-2">
              {message.attachments.map((attachment) => (
                <li
                  key={attachment.id}
                  className="flex items-start gap-2 rounded-lg border bg-background p-3 text-sm"
                >
                  <ImageIcon
                    aria-hidden="true"
                    className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                  />
                  <span className="min-w-0">
                    <span className="block font-medium [overflow-wrap:anywhere]">
                      {attachment.name} · {sizeText(attachment.size)}
                    </span>
                    <span className="block text-muted-foreground">
                      {SUPPORT_ATTACHMENT_SCAN_LABELS[attachment.scanStatus]}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ol>
  );
}
