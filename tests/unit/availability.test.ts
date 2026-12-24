import { DateTime } from "luxon";
import { describe, expect, it } from "vitest";
import {
  ARRIVAL_STEP_MINUTES,
  DEFAULT_AVAILABILITY,
  PERIOD_WINDOWS,
  availableArrivalTimes,
  bookablePeriods,
  candidateArrivalTimes,
  dayTypeForDate,
  formatMinutes,
  isBookingDateAllowed,
  isValidTimeWindow,
  parseTimeToMinutes,
  periodBounds,
  validateArrivalTime,
  windowForDate,
} from "@/lib/domain/availability";
import type { Availability, TimeWindow } from "@/lib/domain/types";

const TZ = "America/Toronto";
const both: TimeWindow = { enabled: true, start: "09:00", end: "17:00" };
const availability = (weekday: TimeWindow, weekend: TimeWindow): Availability => ({
  weekday,
  weekend,
});
const localNow = (iso: string) =>
  DateTime.fromISO(iso, { zone: TZ }).toJSDate();

describe("availability defaults and primitives", () => {
  it("starts with useful default windows and period boundaries", () => {
    expect(DEFAULT_AVAILABILITY.weekday).toEqual({
      enabled: true,
      start: "09:00",
      end: "17:00",
    });
    expect(DEFAULT_AVAILABILITY.weekend).toEqual({
      enabled: true,
      start: "10:00",
      end: "16:00",
    });
    expect(PERIOD_WINDOWS.morning).toEqual({ start: "08:00", end: "12:00" });
    expect(PERIOD_WINDOWS.afternoon).toEqual({
      start: "13:00",
      end: "18:00",
    });
    expect(ARRIVAL_STEP_MINUTES).toBe(30);
  });

  it("parses and formats clock values strictly", () => {
    expect(parseTimeToMinutes("09:30")).toBe(570);
    expect(parseTimeToMinutes("23:59")).toBe(1439);
    expect(parseTimeToMinutes("24:00")).toBeNull();
    expect(parseTimeToMinutes("9:30")).toBeNull();
    expect(parseTimeToMinutes("09:60")).toBeNull();
    expect(formatMinutes(570)).toBe("09:30");
  });

  it("rejects malformed and inverted ranges", () => {
    expect(
      isValidTimeWindow({ enabled: true, start: "09:00", end: "17:00" }),
    ).toBe(true);
    expect(
      isValidTimeWindow({ enabled: true, start: "17:00", end: "09:00" }),
    ).toBe(false);
    expect(
      isValidTimeWindow({ enabled: true, start: "09:00", end: "09:00" }),
    ).toBe(false);
    expect(
      isValidTimeWindow({ enabled: true, start: "9am", end: "17:00" }),
    ).toBe(false);
  });
});

describe("calendar dates and day types", () => {
  it("maps Saturday/Sunday to weekend and Monday to weekday", () => {
    expect(dayTypeForDate("2026-12-26")).toBe("weekend");
    expect(dayTypeForDate("2026-12-27")).toBe("weekend");
    expect(dayTypeForDate("2026-12-28")).toBe("weekday");
    expect(
      windowForDate(availability({ ...both, start: "08:00" }, both), "2026-12-26"),
    ).toEqual(both);
  });

  it("keeps period local wall time across DST changes", () => {
    expect(
      periodBounds("2026-03-07", "morning", TZ).start.toISOString(),
    ).toBe("2026-03-07T13:00:00.000Z");
    expect(
      periodBounds("2026-03-09", "morning", TZ).start.toISOString(),
    ).toBe("2026-03-09T12:00:00.000Z");
    expect(
      periodBounds("2026-10-31", "morning", TZ).start.toISOString(),
    ).toBe("2026-10-31T12:00:00.000Z");
    expect(
      periodBounds("2026-11-01", "morning", TZ).start.toISOString(),
    ).toBe("2026-11-01T13:00:00.000Z");
  });

  it("allows today through 90 calendar days ahead only", () => {
    const now = localNow("2026-12-24T09:00");
    const day90 = DateTime.fromISO("2026-12-24", { zone: TZ })
      .plus({ days: 90 })
      .toISODate()!;
    const day91 = DateTime.fromISO("2026-12-24", { zone: TZ })
      .plus({ days: 91 })
      .toISODate()!;
    expect(isBookingDateAllowed("2026-12-23", now, TZ)).toBe(false);
    expect(isBookingDateAllowed("2026-12-24", now, TZ)).toBe(true);
    expect(isBookingDateAllowed(day90, now, TZ)).toBe(true);
    expect(isBookingDateAllowed(day91, now, TZ)).toBe(false);
    expect(isBookingDateAllowed("2026-02-30", now, TZ)).toBe(false);
  });
});

describe("period selection from provider windows", () => {
  it("offers only afternoon when the provider starts at 14:00", () => {
    const afternoonOnly: TimeWindow = {
      enabled: true,
      start: "14:00",
      end: "18:00",
    };
    const now = localNow("2026-12-24T09:00");
    expect(candidateArrivalTimes(afternoonOnly, "morning")).toEqual([]);
    expect(candidateArrivalTimes(afternoonOnly, "afternoon")).toEqual([
      "14:00",
      "14:30",
      "15:00",
      "15:30",
      "16:00",
      "16:30",
      "17:00",
      "17:30",
    ]);
    expect(
      bookablePeriods(
        "2026-12-28",
        availability(afternoonOnly, both),
        now,
        TZ,
        60,
      ),
    ).toEqual(["afternoon"]);
  });

  it("derives the grid from the intersection, not the whole period", () => {
    expect(candidateArrivalTimes(both, "morning")).toEqual([
      "09:00",
      "09:30",
      "10:00",
      "10:30",
      "11:00",
      "11:30",
    ]);
    expect(candidateArrivalTimes(both, "afternoon")[0]).toBe("13:00");
    expect(candidateArrivalTimes(both, "afternoon").at(-1)).toBe("16:30");
  });

  it("offers only morning for a morning-only window and nothing when disabled", () => {
    const morningOnly: TimeWindow = {
      enabled: true,
      start: "09:00",
      end: "11:30",
    };
    const off: TimeWindow = { enabled: false, start: "09:00", end: "17:00" };
    const now = localNow("2026-12-24T09:00");
    expect(
      bookablePeriods(
        "2026-12-28",
        availability(morningOnly, morningOnly),
        now,
        TZ,
        60,
      ),
    ).toEqual(["morning"]);
    expect(
      bookablePeriods("2026-12-28", availability(off, both), now, TZ, 60),
    ).toEqual([]);
  });
});

describe("same-day lead time and arrival validation", () => {
  const windows = availability(both, both);

  it("requires at least 60 minutes before an arrival slot starts", () => {
    const at1115 = localNow("2026-12-24T11:15");
    expect(
      availableArrivalTimes(
        "2026-12-24",
        both,
        "morning",
        at1115,
        TZ,
        60,
      ),
    ).toEqual([]);
    expect(bookablePeriods("2026-12-24", windows, at1115, TZ, 60)).toEqual([
      "afternoon",
    ]);
    const at1030 = localNow("2026-12-24T10:30");
    expect(
      availableArrivalTimes(
        "2026-12-24",
        both,
        "morning",
        at1030,
        TZ,
        60,
      ),
    ).toContain("11:30");
    expect(bookablePeriods("2026-12-24", windows, at1030, TZ, 60)).toContain(
      "morning",
    );
    const at1031 = localNow("2026-12-24T10:31");
    expect(
      availableArrivalTimes(
        "2026-12-24",
        both,
        "morning",
        at1031,
        TZ,
        60,
      ),
    ).toEqual([]);
    expect(bookablePeriods("2026-12-24", windows, at1031, TZ, 60)).toEqual([
      "afternoon",
    ]);
    expect(
      bookablePeriods(
        "2026-12-23",
        windows,
        localNow("2026-12-24T09:00"),
        TZ,
        60,
      ),
    ).toEqual([]);
  });

  it("validates an arrival against the snapshot and local clock", () => {
    const morningNow = localNow("2026-12-28T08:00");
    expect(
      validateArrivalTime(
        "2026-12-28",
        "morning",
        both,
        "09:30",
        morningNow,
        TZ,
      ),
    ).toBeNull();
    expect(
      validateArrivalTime(
        "2026-12-28",
        "morning",
        both,
        "12:15",
        morningNow,
        TZ,
      ),
    ).toBe("OUTSIDE_WINDOW");
    expect(
      validateArrivalTime(
        "2026-12-28",
        "afternoon",
        both,
        "18:00",
        morningNow,
        TZ,
      ),
    ).toBe("OUTSIDE_WINDOW");
    expect(
      validateArrivalTime(
        "2026-12-28",
        "morning",
        both,
        "09:30",
        localNow("2026-12-28T09:30"),
        TZ,
      ),
    ).toBe("IN_PAST");
    expect(
      validateArrivalTime(
        "2026-12-28",
        "morning",
        both,
        "09:30",
        localNow("2026-12-28T12:00"),
        TZ,
      ),
    ).toBe("BOOKING_EXPIRED");
  });
});
