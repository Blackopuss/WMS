import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  SUPPORT_TICKET_STATUSES,
  SUPPORT_TICKET_TRANSITIONS,
  canDownloadAttachment,
  canTransition,
  formatTicketNumber,
  staffTargetsFrom,
  statusAfterClientReply,
} from "./states";

const MIGRATION = readFileSync(
  path.join(
    process.cwd(),
    "prisma/migrations/20261201120000_wms107_support_tickets/migration.sql",
  ),
  "utf8",
);

function triggerAllows(from: string, to: string): boolean {
  const sources = [
    "OPEN",
    "IN_REVIEW",
    "IN_PROGRESS",
    "WAITING_CUSTOMER",
    "RESOLVED",
  ];
  const targets = [
    "IN_REVIEW",
    "IN_PROGRESS",
    "WAITING_CUSTOMER",
    "RESOLVED",
    "CLOSED",
  ];
  return from === to || (sources.includes(from) && targets.includes(to));
}

describe("support ticket transitions", () => {
  it("the trigger repeats the union of both sides", () => {
    expect(MIGRATION).toContain(
      "OLD.`status` IN ('OPEN', 'IN_REVIEW', 'IN_PROGRESS', 'WAITING_CUSTOMER', 'RESOLVED')",
    );
    expect(MIGRATION).toContain(
      "NEW.`status` IN ('IN_REVIEW', 'IN_PROGRESS', 'WAITING_CUSTOMER', 'RESOLVED', 'CLOSED')",
    );
    for (const from of SUPPORT_TICKET_STATUSES) {
      for (const to of SUPPORT_TICKET_STATUSES) {
        if (from === to) continue;
        const byTable =
          canTransition("CLIENT", from, to) || canTransition("STAFF", from, to);
        expect({ from, to, allowed: byTable }).toEqual({
          from,
          to,
          allowed: triggerAllows(from, to),
        });
      }
    }
  });

  it("closed is final and nothing goes back to open", () => {
    expect(SUPPORT_TICKET_TRANSITIONS.CLOSED).toEqual({});
    for (const from of SUPPORT_TICKET_STATUSES) {
      expect(canTransition("STAFF", from, "OPEN")).toBe(false);
      expect(canTransition("CLIENT", from, "OPEN")).toBe(false);
    }
  });

  it("the client closes, reopens a resolved ticket and answers a waiting one", () => {
    for (const from of [
      "OPEN",
      "IN_REVIEW",
      "IN_PROGRESS",
      "WAITING_CUSTOMER",
      "RESOLVED",
    ] as const) {
      expect(canTransition("CLIENT", from, "CLOSED")).toBe(true);
    }
    expect(canTransition("CLIENT", "RESOLVED", "IN_PROGRESS")).toBe(true);
    expect(canTransition("CLIENT", "WAITING_CUSTOMER", "IN_PROGRESS")).toBe(
      true,
    );
    expect(canTransition("CLIENT", "OPEN", "IN_REVIEW")).toBe(false);
    expect(canTransition("CLIENT", "IN_PROGRESS", "RESOLVED")).toBe(false);
    expect(canTransition("CLIENT", "OPEN", "WAITING_CUSTOMER")).toBe(false);
    expect(statusAfterClientReply("WAITING_CUSTOMER")).toBe("IN_PROGRESS");
    expect(statusAfterClientReply("RESOLVED")).toBe("IN_PROGRESS");
    expect(statusAfterClientReply("IN_REVIEW")).toBe("IN_REVIEW");
  });

  it("the staff moves between every working state", () => {
    expect(staffTargetsFrom("OPEN")).toEqual([
      "IN_REVIEW",
      "IN_PROGRESS",
      "WAITING_CUSTOMER",
      "RESOLVED",
      "CLOSED",
    ]);
    expect(staffTargetsFrom("CLOSED")).toEqual([]);
    expect(staffTargetsFrom("RESOLVED")).not.toContain("RESOLVED");
  });

  it("numbers and downloads", () => {
    expect(formatTicketNumber(1)).toBe("TK-0001");
    expect(formatTicketNumber(12345)).toBe("TK-12345");
    expect(canDownloadAttachment("CLEAN")).toBe(true);
    for (const status of [
      "PENDING",
      "INFECTED",
      "FAILED",
      "",
      null,
      undefined,
    ]) {
      expect(canDownloadAttachment(status)).toBe(false);
    }
  });
});
