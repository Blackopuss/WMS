import {
  addBusinessMs,
  businessMsBetween,
  type BusinessCalendar,
} from "./business-time";
import type { SupportTicketPriority, SupportTicketStatus } from "./states";

export type SlaTargets = {
  firstResponseMinutes: number;
  resolutionMinutes: number;
};

export type SlaTemplateRules = {
  calendar: BusinessCalendar;
  targets: Record<SupportTicketPriority, SlaTargets>;
};

export type SlaClockState =
  "on_time" | "at_risk" | "breached" | "paused" | "met" | "none" | "unknown";

export const SLA_CLOCK_STATE_LABELS: Record<SlaClockState, string> = {
  on_time: "A tiempo",
  at_risk: "Por vencer",
  breached: "Vencido",
  paused: "En pausa",
  met: "Cumplido",
  none: "No aplica",
  unknown: "No se puede calcular",
};

export type SlaClock = {
  state: SlaClockState;
  targetMinutes: number;
  elapsedMinutes: number;
  dueAt: Date | null;
  stoppedAt: Date | null;
};

export type TicketTimes = {
  priority: SupportTicketPriority;
  status: SupportTicketStatus;
  createdAt: Date;
  firstStaffResponseAt: Date | null;
  closedAt: Date | null;
  history: { toStatus: SupportTicketStatus; changedAt: Date }[];
};

export type TicketSla = {
  firstResponse: SlaClock;
  resolution: SlaClock;
  overall: SlaClockState;
};

export const AT_RISK_SHARE = 0.25;

const RESOLUTION_RUNS: readonly SupportTicketStatus[] = [
  "OPEN",
  "IN_REVIEW",
  "IN_PROGRESS",
];

const MINUTE_MS = 60_000;

const SEVERITY: Record<SlaClockState, number> = {
  breached: 5,
  at_risk: 4,
  on_time: 3,
  paused: 2,
  met: 1,
  none: 0,
  unknown: 0,
};

export function worstState(states: SlaClockState[]): SlaClockState {
  return states.reduce<SlaClockState>(
    (worst, state) => (SEVERITY[state] > SEVERITY[worst] ? state : worst),
    "none",
  );
}

function runningState(elapsedMs: number, targetMs: number): SlaClockState {
  if (elapsedMs > targetMs) return "breached";
  return targetMs - elapsedMs <= targetMs * AT_RISK_SHARE
    ? "at_risk"
    : "on_time";
}

function firstResponseClock(
  ticket: TicketTimes,
  rules: SlaTemplateRules,
  now: Date,
): SlaClock {
  const targetMinutes = rules.targets[ticket.priority].firstResponseMinutes;
  const targetMs = targetMinutes * MINUTE_MS;
  const dueAt = addBusinessMs(ticket.createdAt, targetMs, rules.calendar);
  const stoppedAt = ticket.firstStaffResponseAt ?? ticket.closedAt ?? null;
  const until = stoppedAt ?? now;
  const elapsedMs = businessMsBetween(ticket.createdAt, until, rules.calendar);
  const elapsedMinutes = Math.floor(elapsedMs / MINUTE_MS);
  if (stoppedAt === null) {
    return {
      state: runningState(elapsedMs, targetMs),
      targetMinutes,
      elapsedMinutes,
      dueAt,
      stoppedAt: null,
    };
  }
  const breached = elapsedMs > targetMs;
  return {
    state: breached ? "breached" : ticket.firstStaffResponseAt ? "met" : "none",
    targetMinutes,
    elapsedMinutes,
    dueAt,
    stoppedAt,
  };
}

function statusIntervals(
  ticket: TicketTimes,
  now: Date,
): { status: SupportTicketStatus; from: Date; to: Date }[] {
  const changes = [...ticket.history]
    .filter((change) => change.changedAt.getTime() <= now.getTime())
    .sort((a, b) => a.changedAt.getTime() - b.changedAt.getTime());
  if (changes.length === 0) {
    return [{ status: ticket.status, from: ticket.createdAt, to: now }];
  }
  const first = changes[0]!;
  const intervals: { status: SupportTicketStatus; from: Date; to: Date }[] = [];
  if (first.changedAt.getTime() > ticket.createdAt.getTime()) {
    intervals.push({
      status: "OPEN",
      from: ticket.createdAt,
      to: first.changedAt,
    });
  }
  changes.forEach((change, index) => {
    const next = changes[index + 1];
    intervals.push({
      status: change.toStatus,
      from: change.changedAt,
      to: next ? next.changedAt : now,
    });
  });
  return intervals;
}

function resolutionClock(
  ticket: TicketTimes,
  rules: SlaTemplateRules,
  now: Date,
): SlaClock {
  const targetMinutes = rules.targets[ticket.priority].resolutionMinutes;
  const targetMs = targetMinutes * MINUTE_MS;
  const intervals = statusIntervals(ticket, now);
  let elapsedMs = 0;
  let dueAt: Date | null = null;
  for (const interval of intervals) {
    if (!RESOLUTION_RUNS.includes(interval.status)) continue;
    const spent = businessMsBetween(interval.from, interval.to, rules.calendar);
    if (dueAt === null && elapsedMs + spent >= targetMs) {
      dueAt = addBusinessMs(
        interval.from,
        targetMs - elapsedMs,
        rules.calendar,
      );
    }
    elapsedMs += spent;
  }
  const elapsedMinutes = Math.floor(elapsedMs / MINUTE_MS);
  const current = ticket.status;
  const last = intervals[intervals.length - 1];
  if (current === "RESOLVED" || current === "CLOSED") {
    return {
      state: elapsedMs > targetMs ? "breached" : "met",
      targetMinutes,
      elapsedMinutes,
      dueAt,
      stoppedAt: last?.from ?? now,
    };
  }
  if (RESOLUTION_RUNS.includes(current)) {
    if (dueAt === null) {
      dueAt = addBusinessMs(now, targetMs - elapsedMs, rules.calendar);
    }
    return {
      state: runningState(elapsedMs, targetMs),
      targetMinutes,
      elapsedMinutes,
      dueAt,
      stoppedAt: null,
    };
  }
  return {
    state: elapsedMs > targetMs ? "breached" : "paused",
    targetMinutes,
    elapsedMinutes,
    dueAt,
    stoppedAt: null,
  };
}

export function ticketSla(
  ticket: TicketTimes,
  rules: SlaTemplateRules,
  now: Date,
): TicketSla {
  const firstResponse = firstResponseClock(ticket, rules, now);
  const resolution = resolutionClock(ticket, rules, now);
  return {
    firstResponse,
    resolution,
    overall: worstState([firstResponse.state, resolution.state]),
  };
}

export function isBreached(sla: TicketSla): boolean {
  return (
    sla.firstResponse.state === "breached" ||
    sla.resolution.state === "breached"
  );
}

export function isAtRisk(sla: TicketSla): boolean {
  return !isBreached(sla) && sla.overall === "at_risk";
}
