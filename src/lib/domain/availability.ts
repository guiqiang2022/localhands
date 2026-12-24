import { DateTime } from "luxon";
import type {
  ArrivalValidationError,
  Availability,
  DayType,
  Period,
  PeriodBounds,
  TimeWindow,
} from "./types";

export const ARRIVAL_STEP_MINUTES = 30;
export const MAX_BOOKING_DAYS = 90;
export const BOOKING_LEAD_MINUTES = 60;

export const PERIOD_WINDOWS: Record<Period, { start: string; end: string }> = {
  morning: { start: "08:00", end: "12:00" },
  afternoon: { start: "13:00", end: "18:00" },
};

export const DEFAULT_AVAILABILITY: Availability = {
  weekday: { enabled: true, start: "09:00", end: "17:00" },
  weekend: { enabled: true, start: "10:00", end: "16:00" },
};

const TIME_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function parseTimeToMinutes(value: string): number | null {
  if (!TIME_PATTERN.test(value)) return null;
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

export function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return `${String(hours).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
}

export function isValidTimeWindow(window: TimeWindow): boolean {
  const start = parseTimeToMinutes(window.start);
  const end = parseTimeToMinutes(window.end);
  return start !== null && end !== null && end > start;
}

function parseDate(date: string): DateTime | null {
  if (!DATE_PATTERN.test(date)) return null;
  const parsed = DateTime.fromISO(date, { zone: "utc" });
  return parsed.isValid && parsed.toISODate() === date ? parsed : null;
}

function dateOrdinal(date: DateTime): number {
  return Date.UTC(date.year, date.month - 1, date.day) / 86_400_000;
}

function localToday(now: Date, timeZone: string): DateTime {
  return DateTime.fromJSDate(now, { zone: timeZone }).startOf("day");
}

export function dayTypeForDate(date: string): DayType {
  const parsed = parseDate(date);
  if (!parsed) throw new RangeError(`Invalid calendar date: ${date}`);
  return parsed.weekday >= 6 ? "weekend" : "weekday";
}

export function windowForDate(
  availability: Availability,
  date: string,
): TimeWindow {
  return availability[dayTypeForDate(date)];
}

export function candidateArrivalTimes(
  window: TimeWindow,
  period: Period,
): string[] {
  if (!window.enabled) return [];

  const windowStart = parseTimeToMinutes(window.start);
  const windowEnd = parseTimeToMinutes(window.end);
  if (windowStart === null || windowEnd === null || windowEnd <= windowStart) {
    return [];
  }

  const periodStart = parseTimeToMinutes(PERIOD_WINDOWS[period].start)!;
  const periodEnd = parseTimeToMinutes(PERIOD_WINDOWS[period].end)!;
  const start = Math.max(windowStart, periodStart);
  const end = Math.min(windowEnd, periodEnd);
  if (end <= start) return [];

  const first = Math.ceil(start / ARRIVAL_STEP_MINUTES) * ARRIVAL_STEP_MINUTES;
  const times: string[] = [];
  for (let minute = first; minute < end; minute += ARRIVAL_STEP_MINUTES) {
    times.push(formatMinutes(minute));
  }
  return times;
}

export function availableArrivalTimes(
  date: string,
  window: TimeWindow,
  period: Period,
  now: Date,
  timeZone: string,
  leadMinutes: number = BOOKING_LEAD_MINUTES,
): string[] {
  const candidates = candidateArrivalTimes(window, period);
  if (candidates.length === 0) return [];

  const threshold = now.getTime() + leadMinutes * 60_000;
  return candidates.filter((time) => {
    const instant = DateTime.fromISO(`${date}T${time}`, { zone: timeZone });
    return instant.isValid && instant.toMillis() >= threshold;
  });
}

export function periodBounds(
  date: string,
  period: Period,
  timeZone: string,
): PeriodBounds {
  const start = DateTime.fromISO(
    `${date}T${PERIOD_WINDOWS[period].start}`,
    { zone: timeZone },
  );
  const end = DateTime.fromISO(`${date}T${PERIOD_WINDOWS[period].end}`, {
    zone: timeZone,
  });
  if (!start.isValid || !end.isValid) {
    throw new RangeError(`Invalid date or period: ${date} ${period}`);
  }
  return { start: start.toJSDate(), end: end.toJSDate() };
}

export function isBookingDateAllowed(
  date: string,
  now: Date,
  timeZone: string,
  maxDays: number = MAX_BOOKING_DAYS,
): boolean {
  const parsed = parseDate(date);
  if (!parsed) return false;

  const today = localToday(now, timeZone);
  const difference = dateOrdinal(parsed) - dateOrdinal(today);
  return difference >= 0 && difference <= maxDays;
}

export function bookablePeriods(
  date: string,
  availability: Availability,
  now: Date,
  timeZone: string,
  leadMinutes: number = BOOKING_LEAD_MINUTES,
): Period[] {
  if (!isBookingDateAllowed(date, now, timeZone)) return [];

  const window = windowForDate(availability, date);
  if (!isValidTimeWindow(window)) return [];

  return (Object.keys(PERIOD_WINDOWS) as Period[]).filter(
    (period) =>
      availableArrivalTimes(date, window, period, now, timeZone, leadMinutes)
        .length > 0,
  );
}

export function validateArrivalTime(
  date: string,
  period: Period,
  availabilitySnapshot: TimeWindow,
  arrivalTime: string,
  now: Date,
  timeZone: string,
): ArrivalValidationError {
  const { start, end } = periodBounds(date, period, timeZone);
  if (now.getTime() >= end.getTime()) return "BOOKING_EXPIRED";

  const allowed = candidateArrivalTimes(availabilitySnapshot, period);
  if (!allowed.includes(arrivalTime)) return "OUTSIDE_WINDOW";

  const arrival = DateTime.fromISO(`${date}T${arrivalTime}`, {
    zone: timeZone,
  });
  if (!arrival.isValid || arrival.toMillis() <= now.getTime()) return "IN_PAST";

  // A booking can only be confirmed for the same calendar day it was offered.
  if (start.getTime() >= end.getTime()) return "BOOKING_EXPIRED";
  return null;
}
