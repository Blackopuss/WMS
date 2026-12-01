export type BusinessCalendar = {
  timeZone: string;
  workDays: readonly number[];
  startMinute: number;
  endMinute: number;
  holidays: readonly string[];
};

export type LocalDate = { year: number; month: number; day: number };

const MINUTE_MS = 60_000;
export const DAY_SCAN_MAX = 3_700;

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterOf(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
}

export function isValidTimeZone(value: unknown): value is string {
  if (typeof value !== "string" || value === "" || value.length > 64) {
    return false;
  }
  try {
    formatterOf(value);
    return true;
  } catch {
    return false;
  }
}

function wallClockOf(instant: number, timeZone: string) {
  const parts = formatterOf(timeZone).formatToParts(new Date(instant));
  const value = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value ?? "0");
  return {
    year: value("year"),
    month: value("month"),
    day: value("day"),
    hour: value("hour"),
    minute: value("minute"),
    second: value("second"),
  };
}

function offsetAt(instant: number, timeZone: string): number {
  const wall = wallClockOf(instant, timeZone);
  const asUtc = Date.UTC(
    wall.year,
    wall.month - 1,
    wall.day,
    wall.hour,
    wall.minute,
    wall.second,
  );
  return asUtc - (instant - (((instant % 1000) + 1000) % 1000));
}

export function zonedDateTimeToUtc(
  date: LocalDate,
  minuteOfDay: number,
  timeZone: string,
): Date {
  const wanted = Date.UTC(date.year, date.month - 1, date.day, 0, minuteOfDay);
  const before = wanted - offsetAt(wanted - 86_400_000, timeZone);
  const after = wanted - offsetAt(wanted + 86_400_000, timeZone);
  const valid = [before, after].filter(
    (candidate) => offsetAt(candidate, timeZone) === wanted - candidate,
  );
  return new Date(valid.length > 0 ? Math.min(...valid) : before);
}

export function localDateOf(instant: Date, timeZone: string): LocalDate {
  const wall = wallClockOf(instant.getTime(), timeZone);
  return { year: wall.year, month: wall.month, day: wall.day };
}

export function nextLocalDate(date: LocalDate, days = 1): LocalDate {
  const moved = new Date(Date.UTC(date.year, date.month - 1, date.day + days));
  return {
    year: moved.getUTCFullYear(),
    month: moved.getUTCMonth() + 1,
    day: moved.getUTCDate(),
  };
}

export function formatLocalDate(date: LocalDate): string {
  return `${String(date.year).padStart(4, "0")}-${String(date.month).padStart(2, "0")}-${String(date.day).padStart(2, "0")}`;
}

export function parseLocalDate(value: unknown): LocalDate | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }
  const [year, month, day] = value.split("-").map(Number) as [
    number,
    number,
    number,
  ];
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

function isoWeekday(date: LocalDate): number {
  const weekday = new Date(
    Date.UTC(date.year, date.month - 1, date.day),
  ).getUTCDay();
  return weekday === 0 ? 7 : weekday;
}

const windowCache = new WeakMap<
  BusinessCalendar,
  Map<string, [number, number] | null>
>();

function windowOf(
  date: LocalDate,
  calendar: BusinessCalendar,
): [number, number] | null {
  let cache = windowCache.get(calendar);
  if (!cache) {
    cache = new Map();
    windowCache.set(calendar, cache);
  }
  const key = formatLocalDate(date);
  const known = cache.get(key);
  if (known !== undefined) return known;
  let window: [number, number] | null = null;
  if (
    calendar.workDays.includes(isoWeekday(date)) &&
    !calendar.holidays.includes(key)
  ) {
    const start = zonedDateTimeToUtc(
      date,
      calendar.startMinute,
      calendar.timeZone,
    ).getTime();
    const end = zonedDateTimeToUtc(
      date,
      calendar.endMinute,
      calendar.timeZone,
    ).getTime();
    window = end > start ? [start, end] : null;
  }
  cache.set(key, window);
  return window;
}

function surelyStartsAfter(date: LocalDate, instant: number): boolean {
  return Date.UTC(date.year, date.month - 1, date.day) - 86_400_000 >= instant;
}

export class NoBusinessTimeError extends Error {
  constructor() {
    super("The calendar has no business time in the scanned range");
  }
}

export function businessMsBetween(
  from: Date,
  to: Date,
  calendar: BusinessCalendar,
): number {
  const start = from.getTime();
  const end = to.getTime();
  if (!(end > start)) return 0;
  let date = nextLocalDate(localDateOf(from, calendar.timeZone), -1);
  let total = 0;
  while (!surelyStartsAfter(date, end)) {
    const window = windowOf(date, calendar);
    if (window) {
      const overlap = Math.min(window[1], end) - Math.max(window[0], start);
      if (overlap > 0) total += overlap;
    }
    date = nextLocalDate(date);
  }
  return total;
}

export function businessMinutesBetween(
  from: Date,
  to: Date,
  calendar: BusinessCalendar,
): number {
  return Math.floor(businessMsBetween(from, to, calendar) / MINUTE_MS);
}

export function addBusinessMs(
  from: Date,
  amountMs: number,
  calendar: BusinessCalendar,
): Date {
  const start = from.getTime();
  if (!(amountMs > 0)) return new Date(start);
  let date = nextLocalDate(localDateOf(from, calendar.timeZone), -1);
  let left = amountMs;
  for (let scanned = 0; scanned <= DAY_SCAN_MAX; scanned += 1) {
    const window = windowOf(date, calendar);
    if (window && window[1] > start) {
      const opens = Math.max(window[0], start);
      const available = window[1] - opens;
      if (left <= available) return new Date(opens + left);
      left -= available;
    }
    date = nextLocalDate(date);
  }
  throw new NoBusinessTimeError();
}

export function addBusinessMinutes(
  from: Date,
  minutes: number,
  calendar: BusinessCalendar,
): Date {
  return addBusinessMs(from, minutes * MINUTE_MS, calendar);
}

function nthWeekdayOfMonth(
  year: number,
  month: number,
  isoDay: number,
  nth: number,
): LocalDate {
  const first: LocalDate = { year, month, day: 1 };
  const shift = (isoDay - isoWeekday(first) + 7) % 7;
  return { year, month, day: 1 + shift + (nth - 1) * 7 };
}

export function statutoryHolidays(year: number): string[] {
  return [
    { year, month: 1, day: 1 },
    nthWeekdayOfMonth(year, 2, 1, 1),
    nthWeekdayOfMonth(year, 3, 1, 3),
    { year, month: 5, day: 1 },
    { year, month: 9, day: 16 },
    nthWeekdayOfMonth(year, 11, 1, 3),
    { year, month: 12, day: 25 },
  ].map(formatLocalDate);
}

function changesClock(timeZone: string, year: number): number {
  const offsets = [0, 3, 6, 9].map((month) =>
    offsetAt(Date.UTC(year, month, 1, 12), timeZone),
  );
  return Math.ceil((Math.max(...offsets) - Math.min(...offsets)) / MINUTE_MS);
}

export function guaranteedBusinessMinutes(
  calendar: BusinessCalendar,
  year: number = new Date().getUTCFullYear(),
): number {
  const workDays = new Set(calendar.workDays).size;
  const fullWeeks = Math.floor((DAY_SCAN_MAX - 8) / 7);
  const days = fullWeeks * workDays - new Set(calendar.holidays).size;
  const perDay =
    calendar.endMinute -
    calendar.startMinute -
    changesClock(calendar.timeZone, year);
  return Math.max(0, days) * Math.max(0, perDay);
}
