import { DateTime } from "luxon";
import {
  MAX_BOOKING_DAYS,
  bookablePeriods,
  dayTypeForDate,
} from "@/lib/domain/availability";
import type { DayType, Period } from "@/lib/domain/types";
import { getAdminDb } from "./firebase-admin";
import { ApiError } from "./http";
import { slotLockId } from "./ids";
import { getProviderRecord } from "./providers";

export type SlotState = "available" | "booked" | "unavailable";

export interface DayAvailability {
  dayType: DayType;
  periods: Record<Period, SlotState>;
}

export interface ProviderMonthAvailability {
  serviceId: string;
  month: string;
  today: string;
  maxDate: string;
  timeZone: string;
  days: Record<string, DayAvailability>;
}

export function bookingClockConfig(): {
  timeZone: string;
  leadMinutes: number;
} {
  const timeZone = process.env.APP_TIMEZONE?.trim() || "America/Toronto";
  const parsedLead = Number(process.env.BOOKING_LEAD_MINUTES ?? "60");
  return {
    timeZone,
    leadMinutes:
      Number.isFinite(parsedLead) && parsedLead >= 0 ? parsedLead : 60,
  };
}

export async function getProviderMonth(
  providerId: string,
  serviceId: string,
  month?: string,
  now: Date = new Date(),
): Promise<ProviderMonthAvailability> {
  const { timeZone, leadMinutes } = bookingClockConfig();
  const record = await getProviderRecord(providerId);
  if (!record) throw new ApiError("PROVIDER_NOT_FOUND", 404);
  const service = record.services.find((item) => item.id === serviceId);
  if (!service) throw new ApiError("SERVICE_NOT_FOUND", 404, "serviceId");

  const today = DateTime.fromJSDate(now, { zone: timeZone }).toISODate();
  if (!today) throw new Error("Could not determine marketplace date.");
  const targetMonth = month ?? today.slice(0, 7);
  const monthStart = DateTime.fromISO(`${targetMonth}-01`, {
    zone: timeZone,
  });
  if (
    !/^\d{4}-\d{2}$/.test(targetMonth) ||
    !monthStart.isValid ||
    monthStart.toFormat("yyyy-MM") !== targetMonth
  ) {
    throw new ApiError("INVALID_INPUT", 400, "month");
  }
  const maxDate = DateTime.fromISO(today, { zone: timeZone })
    .plus({ days: MAX_BOOKING_DAYS })
    .toISODate()!;
  const daysInMonth = monthStart.daysInMonth;
  if (!daysInMonth) throw new Error("Could not determine days in month.");

  const dates: string[] = [];
  const offered = new Map<string, Set<Period>>();
  for (let day = 1; day <= daysInMonth; day += 1) {
    const date = monthStart.set({ day }).toISODate();
    if (!date) continue;
    dates.push(date);
    offered.set(
      date,
      new Set(
        bookablePeriods(
          date,
          service.availability,
          now,
          timeZone,
          leadMinutes,
        ),
      ),
    );
  }

  const lockChecks = dates.flatMap((date) =>
    (["morning", "afternoon"] as Period[])
      .filter((period) => offered.get(date)?.has(period))
      .map((period) =>
        getAdminDb()
          .collection("slotLocks")
          .doc(slotLockId(providerId, date, period))
          .get(),
      ),
  );
  const lockSnapshots = await Promise.all(lockChecks);
  const lockedIds = new Set(
    lockSnapshots.filter((snapshot) => snapshot.exists).map((snapshot) => snapshot.id),
  );

  const days: Record<string, DayAvailability> = {};
  for (const date of dates) {
    const periods: Record<Period, SlotState> = {
      morning: "unavailable",
      afternoon: "unavailable",
    };
    for (const period of ["morning", "afternoon"] as Period[]) {
      if (!offered.get(date)?.has(period)) continue;
      periods[period] = lockedIds.has(slotLockId(providerId, date, period))
        ? "booked"
        : "available";
    }
    days[date] = { dayType: dayTypeForDate(date), periods };
  }

  return {
    serviceId,
    month: targetMonth,
    today,
    maxDate,
    timeZone,
    days,
  };
}
