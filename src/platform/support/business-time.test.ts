import { describe, expect, it } from "vitest";

import {
  NoBusinessTimeError,
  addBusinessMinutes,
  businessMinutesBetween,
  guaranteedBusinessMinutes,
  isValidTimeZone,
  localDateOf,
  parseLocalDate,
  statutoryHolidays,
  zonedDateTimeToUtc,
  type BusinessCalendar,
} from "./business-time";

const MEXICO: BusinessCalendar = {
  timeZone: "America/Mexico_City",
  workDays: [1, 2, 3, 4, 5],
  startMinute: 9 * 60,
  endMinute: 18 * 60,
  holidays: [],
};

const NEW_YORK: BusinessCalendar = {
  ...MEXICO,
  timeZone: "America/New_York",
};

const at = (iso: string) => new Date(iso);

describe("zonedDateTimeToUtc", () => {
  it("converts Mexico City office hours (UTC-6, no daylight saving)", () => {
    expect(
      zonedDateTimeToUtc(
        { year: 2026, month: 12, day: 1 },
        540,
        MEXICO.timeZone,
      ),
    ).toEqual(at("2026-12-01T15:00:00.000Z"));
    expect(
      zonedDateTimeToUtc(
        { year: 2026, month: 7, day: 1 },
        540,
        MEXICO.timeZone,
      ),
    ).toEqual(at("2026-07-01T15:00:00.000Z"));
  });

  it("follows daylight saving where the zone still uses it", () => {
    expect(
      zonedDateTimeToUtc(
        { year: 2026, month: 1, day: 15 },
        540,
        "America/New_York",
      ),
    ).toEqual(at("2026-01-15T14:00:00.000Z"));
    expect(
      zonedDateTimeToUtc(
        { year: 2026, month: 7, day: 15 },
        540,
        "America/New_York",
      ),
    ).toEqual(at("2026-07-15T13:00:00.000Z"));
  });

  it("takes the first of a repeated hour and moves a missing hour forward", () => {
    expect(
      zonedDateTimeToUtc(
        { year: 2026, month: 11, day: 1 },
        90,
        "America/New_York",
      ),
    ).toEqual(at("2026-11-01T05:30:00.000Z"));
    expect(
      zonedDateTimeToUtc(
        { year: 2026, month: 3, day: 8 },
        150,
        "America/New_York",
      ),
    ).toEqual(at("2026-03-08T07:30:00.000Z"));
  });

  it("handles midnight and the end of the day", () => {
    expect(
      zonedDateTimeToUtc(
        { year: 2026, month: 12, day: 31 },
        0,
        MEXICO.timeZone,
      ),
    ).toEqual(at("2026-12-31T06:00:00.000Z"));
    expect(
      zonedDateTimeToUtc(
        { year: 2026, month: 12, day: 31 },
        1440,
        MEXICO.timeZone,
      ),
    ).toEqual(at("2027-01-01T06:00:00.000Z"));
  });
});

describe("localDateOf", () => {
  it("reads the calendar day of the zone, not of UTC", () => {
    expect(
      localDateOf(at("2026-12-02T05:59:59.999Z"), MEXICO.timeZone),
    ).toEqual({
      year: 2026,
      month: 12,
      day: 1,
    });
    expect(
      localDateOf(at("2026-12-02T06:00:00.000Z"), MEXICO.timeZone),
    ).toEqual({
      year: 2026,
      month: 12,
      day: 2,
    });
  });
});

describe("addBusinessMinutes", () => {
  it("adds inside the same business day", () => {
    expect(addBusinessMinutes(at("2026-12-01T16:00:00Z"), 60, MEXICO)).toEqual(
      at("2026-12-01T17:00:00Z"),
    );
  });

  it("starts at opening time when asked before office hours", () => {
    expect(addBusinessMinutes(at("2026-12-01T12:00:00Z"), 30, MEXICO)).toEqual(
      at("2026-12-01T15:30:00Z"),
    );
  });

  it("carries over to the next business day after closing", () => {
    expect(addBusinessMinutes(at("2026-12-01T23:30:00Z"), 60, MEXICO)).toEqual(
      at("2026-12-02T15:30:00Z"),
    );
    expect(addBusinessMinutes(at("2026-12-01T23:00:00Z"), 120, MEXICO)).toEqual(
      at("2026-12-02T16:00:00Z"),
    );
  });

  it("skips the weekend", () => {
    expect(addBusinessMinutes(at("2026-12-05T00:30:00Z"), 60, MEXICO)).toEqual(
      at("2026-12-07T16:00:00Z"),
    );
    expect(addBusinessMinutes(at("2026-12-05T18:00:00Z"), 540, MEXICO)).toEqual(
      at("2026-12-08T00:00:00Z"),
    );
  });

  it("skips holidays", () => {
    const withHoliday = { ...MEXICO, holidays: ["2026-12-25"] };
    expect(
      addBusinessMinutes(at("2026-12-25T00:30:00Z"), 60, withHoliday),
    ).toEqual(at("2026-12-28T16:00:00Z"));
  });

  it("ends exactly at closing time when the minutes fill the day", () => {
    expect(addBusinessMinutes(at("2026-12-01T15:00:00Z"), 540, MEXICO)).toEqual(
      at("2026-12-02T00:00:00Z"),
    );
  });

  it("keeps the start for zero minutes", () => {
    expect(addBusinessMinutes(at("2026-12-05T18:00:00Z"), 0, MEXICO)).toEqual(
      at("2026-12-05T18:00:00Z"),
    );
  });

  it("uses the business hours of each side of a daylight saving change", () => {
    expect(
      addBusinessMinutes(at("2026-03-06T22:00:00Z"), 120, NEW_YORK),
    ).toEqual(at("2026-03-09T14:00:00Z"));
  });

  it("covers a whole-day shift across local midnight", () => {
    const allDay = { ...MEXICO, startMinute: 0, endMinute: 1440 };
    expect(addBusinessMinutes(at("2026-12-04T23:00:00Z"), 120, allDay)).toEqual(
      at("2026-12-05T01:00:00Z"),
    );
    expect(addBusinessMinutes(at("2026-12-05T05:00:00Z"), 120, allDay)).toEqual(
      at("2026-12-07T07:00:00Z"),
    );
  });

  it("refuses a calendar without business time", () => {
    const blocked = { ...MEXICO, startMinute: 600, endMinute: 600 };
    expect(() =>
      addBusinessMinutes(at("2026-12-01T15:00:00Z"), 1, blocked),
    ).toThrow(NoBusinessTimeError);
  });
});

describe("businessMinutesBetween", () => {
  it("measures only office hours on business days", () => {
    expect(
      businessMinutesBetween(
        at("2026-12-04T23:00:00Z"),
        at("2026-12-07T16:00:00Z"),
        MEXICO,
      ),
    ).toBe(120);
    expect(
      businessMinutesBetween(
        at("2026-11-30T00:00:00Z"),
        at("2026-12-07T00:00:00Z"),
        MEXICO,
      ),
    ).toBe(5 * 540);
  });

  it("is zero for an empty or backward range", () => {
    expect(
      businessMinutesBetween(
        at("2026-12-01T16:00:00Z"),
        at("2026-12-01T16:00:00Z"),
        MEXICO,
      ),
    ).toBe(0);
    expect(
      businessMinutesBetween(
        at("2026-12-01T17:00:00Z"),
        at("2026-12-01T16:00:00Z"),
        MEXICO,
      ),
    ).toBe(0);
  });

  it("truncates partial minutes", () => {
    expect(
      businessMinutesBetween(
        at("2026-12-01T16:00:00.000Z"),
        at("2026-12-01T16:01:59.999Z"),
        MEXICO,
      ),
    ).toBe(1);
  });

  it("is the inverse of addBusinessMinutes", () => {
    const starts = [
      "2026-12-01T12:00:00Z",
      "2026-12-04T23:59:00Z",
      "2026-12-05T10:00:00Z",
      "2026-03-06T20:00:00Z",
      "2026-10-30T21:15:00Z",
    ];
    for (const calendar of [MEXICO, NEW_YORK]) {
      for (const start of starts) {
        for (const minutes of [1, 59, 540, 541, 2700, 5400]) {
          const due = addBusinessMinutes(at(start), minutes, calendar);
          expect(businessMinutesBetween(at(start), due, calendar)).toBe(
            minutes,
          );
        }
      }
    }
  });

  it("measures the same office hours across a daylight saving change", () => {
    expect(
      businessMinutesBetween(
        at("2026-10-30T00:00:00Z"),
        at("2026-11-03T00:00:00Z"),
        NEW_YORK,
      ),
    ).toBe(2 * 540);
  });
});

describe("dates and zones", () => {
  it("validates calendar days", () => {
    expect(parseLocalDate("2026-02-28")).toEqual({
      year: 2026,
      month: 2,
      day: 28,
    });
    expect(parseLocalDate("2026-02-29")).toBeNull();
    expect(parseLocalDate("2026-2-1")).toBeNull();
    expect(parseLocalDate(20260201)).toBeNull();
  });

  it("knows real time zones only", () => {
    expect(isValidTimeZone("America/Mexico_City")).toBe(true);
    expect(isValidTimeZone("America/Narnia")).toBe(false);
    expect(isValidTimeZone("")).toBe(false);
  });

  it("lists the fixed and movable statutory holidays of a year", () => {
    expect(statutoryHolidays(2027)).toEqual([
      "2027-01-01",
      "2027-02-01",
      "2027-03-15",
      "2027-05-01",
      "2027-09-16",
      "2027-11-15",
      "2027-12-25",
    ]);
    expect(statutoryHolidays(2026)).toEqual([
      "2026-01-01",
      "2026-02-02",
      "2026-03-16",
      "2026-05-01",
      "2026-09-16",
      "2026-11-16",
      "2026-12-25",
    ]);
  });
});

describe("guaranteedBusinessMinutes", () => {
  it("is what every start date reaches within the scanned days", () => {
    const reachable = guaranteedBusinessMinutes(MEXICO, 2026);
    expect(reachable).toBe(Math.floor((3700 - 8) / 7) * 5 * 540);
    expect(() =>
      addBusinessMinutes(at("2026-12-04T23:59:00Z"), reachable, MEXICO),
    ).not.toThrow();
  });

  it("shrinks with holidays, a short day and daylight saving", () => {
    const short = { ...MEXICO, endMinute: 560 };
    expect(guaranteedBusinessMinutes(short, 2026)).toBe(
      Math.floor((3700 - 8) / 7) * 5 * 20,
    );
    expect(
      guaranteedBusinessMinutes({ ...MEXICO, holidays: ["2027-01-01"] }, 2026),
    ).toBe((Math.floor((3700 - 8) / 7) * 5 - 1) * 540);
    expect(guaranteedBusinessMinutes(NEW_YORK, 2026)).toBe(
      Math.floor((3700 - 8) / 7) * 5 * 480,
    );
  });
});
