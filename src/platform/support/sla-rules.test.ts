import { describe, expect, it } from "vitest";

import {
  ticketSla,
  worstState,
  type SlaTemplateRules,
  type TicketTimes,
} from "./sla-rules";

const RULES: SlaTemplateRules = {
  calendar: {
    timeZone: "America/Mexico_City",
    workDays: [1, 2, 3, 4, 5],
    startMinute: 540,
    endMinute: 1080,
    holidays: [],
  },
  targets: {
    P1: { firstResponseMinutes: 60, resolutionMinutes: 540 },
    P2: { firstResponseMinutes: 240, resolutionMinutes: 1620 },
    P3: { firstResponseMinutes: 540, resolutionMinutes: 2700 },
    P4: { firstResponseMinutes: 1080, resolutionMinutes: 5400 },
  },
};

const at = (iso: string) => new Date(iso);

function ticket(overrides: Partial<TicketTimes> = {}): TicketTimes {
  const createdAt = overrides.createdAt ?? at("2026-12-01T16:00:00Z");
  return {
    priority: "P1",
    status: "OPEN",
    createdAt,
    firstStaffResponseAt: null,
    closedAt: null,
    history: [{ toStatus: "OPEN", changedAt: createdAt }],
    ...overrides,
  };
}

describe("first response clock", () => {
  it("is on time, then at risk, then breached while nobody answers", () => {
    expect(
      ticketSla(ticket(), RULES, at("2026-12-01T16:30:00Z")).firstResponse,
    ).toMatchObject({
      state: "on_time",
      elapsedMinutes: 30,
      dueAt: at("2026-12-01T17:00:00Z"),
    });
    expect(
      ticketSla(ticket(), RULES, at("2026-12-01T16:50:00Z")).firstResponse
        .state,
    ).toBe("at_risk");
    expect(
      ticketSla(ticket(), RULES, at("2026-12-01T17:00:00Z")).firstResponse
        .state,
    ).toBe("at_risk");
    expect(
      ticketSla(ticket(), RULES, at("2026-12-01T17:00:01Z")).firstResponse
        .state,
    ).toBe("breached");
  });

  it("does not run outside office hours", () => {
    const late = ticket({ createdAt: at("2026-12-01T23:30:00Z") });
    expect(
      ticketSla(late, RULES, at("2026-12-02T14:59:00Z")).firstResponse,
    ).toMatchObject({ state: "on_time", elapsedMinutes: 30 });
  });

  it("stops at the first staff answer", () => {
    const answered = ticket({
      firstStaffResponseAt: at("2026-12-01T16:40:00Z"),
    });
    expect(
      ticketSla(answered, RULES, at("2026-12-03T16:00:00Z")).firstResponse,
    ).toMatchObject({ state: "met", elapsedMinutes: 40 });
    const slow = ticket({ firstStaffResponseAt: at("2026-12-01T18:00:00Z") });
    expect(
      ticketSla(slow, RULES, at("2026-12-03T16:00:00Z")).firstResponse.state,
    ).toBe("breached");
  });

  it("does not apply when the company closed before any answer", () => {
    const closed = ticket({
      status: "CLOSED",
      closedAt: at("2026-12-01T16:20:00Z"),
      history: [
        { toStatus: "OPEN", changedAt: at("2026-12-01T16:00:00Z") },
        { toStatus: "CLOSED", changedAt: at("2026-12-01T16:20:00Z") },
      ],
    });
    const sla = ticketSla(closed, RULES, at("2026-12-04T16:00:00Z"));
    expect(sla.firstResponse.state).toBe("none");
    expect(sla.resolution).toMatchObject({ state: "met", elapsedMinutes: 20 });
  });
});

describe("resolution clock", () => {
  it("pauses while waiting for the customer", () => {
    const waiting = ticket({
      status: "WAITING_CUSTOMER",
      firstStaffResponseAt: at("2026-12-01T16:10:00Z"),
      history: [
        { toStatus: "OPEN", changedAt: at("2026-12-01T16:00:00Z") },
        { toStatus: "WAITING_CUSTOMER", changedAt: at("2026-12-01T17:00:00Z") },
      ],
    });
    const sla = ticketSla(waiting, RULES, at("2026-12-08T16:00:00Z"));
    expect(sla.resolution).toMatchObject({
      state: "paused",
      elapsedMinutes: 60,
      dueAt: null,
    });
    expect(sla.overall).toBe("paused");
  });

  it("resumes where it stopped when the customer answers", () => {
    const resumed = ticket({
      status: "IN_PROGRESS",
      firstStaffResponseAt: at("2026-12-01T16:10:00Z"),
      history: [
        { toStatus: "OPEN", changedAt: at("2026-12-01T16:00:00Z") },
        { toStatus: "WAITING_CUSTOMER", changedAt: at("2026-12-01T17:00:00Z") },
        { toStatus: "IN_PROGRESS", changedAt: at("2026-12-03T16:00:00Z") },
      ],
    });
    const sla = ticketSla(resumed, RULES, at("2026-12-03T17:00:00Z"));
    expect(sla.resolution).toMatchObject({
      state: "on_time",
      elapsedMinutes: 120,
      dueAt: at("2026-12-04T00:00:00Z"),
    });
  });

  it("keeps a breach when the ticket is paused after the deadline", () => {
    const late = ticket({
      status: "WAITING_CUSTOMER",
      firstStaffResponseAt: at("2026-12-01T16:10:00Z"),
      history: [
        { toStatus: "OPEN", changedAt: at("2026-12-01T16:00:00Z") },
        { toStatus: "WAITING_CUSTOMER", changedAt: at("2026-12-02T18:00:00Z") },
      ],
    });
    const sla = ticketSla(late, RULES, at("2026-12-03T16:00:00Z"));
    expect(sla.resolution.state).toBe("breached");
    expect(sla.resolution.dueAt).toEqual(at("2026-12-02T16:00:00Z"));
    expect(sla.overall).toBe("breached");
  });

  it("stops when resolved and counts again if reopened", () => {
    const resolved = ticket({
      status: "RESOLVED",
      firstStaffResponseAt: at("2026-12-01T16:10:00Z"),
      history: [
        { toStatus: "OPEN", changedAt: at("2026-12-01T16:00:00Z") },
        { toStatus: "RESOLVED", changedAt: at("2026-12-01T18:00:00Z") },
      ],
    });
    expect(
      ticketSla(resolved, RULES, at("2026-12-09T16:00:00Z")).resolution,
    ).toMatchObject({
      state: "met",
      elapsedMinutes: 120,
      stoppedAt: at("2026-12-01T18:00:00Z"),
    });
    const reopened = ticket({
      status: "IN_PROGRESS",
      firstStaffResponseAt: at("2026-12-01T16:10:00Z"),
      history: [
        ...resolved.history,
        { toStatus: "IN_PROGRESS", changedAt: at("2026-12-02T15:00:00Z") },
      ],
    });
    expect(
      ticketSla(reopened, RULES, at("2026-12-02T16:00:00Z")).resolution,
    ).toMatchObject({ state: "on_time", elapsedMinutes: 180 });
  });

  it("works without history for an old ticket", () => {
    const old = ticket({ history: [] });
    expect(
      ticketSla(old, RULES, at("2026-12-01T17:00:00Z")).resolution,
    ).toMatchObject({ state: "on_time", elapsedMinutes: 60 });
  });

  it("uses the targets of the priority", () => {
    const low = ticket({ priority: "P4" });
    expect(
      ticketSla(low, RULES, at("2026-12-02T16:00:00Z")).resolution,
    ).toMatchObject({ targetMinutes: 5400, state: "on_time" });
  });
});

describe("worstState", () => {
  it("orders breached over at risk over on time", () => {
    expect(worstState(["met", "breached", "on_time"])).toBe("breached");
    expect(worstState(["paused", "at_risk"])).toBe("at_risk");
    expect(worstState(["met", "none"])).toBe("met");
    expect(worstState([])).toBe("none");
  });
});
