export const LOCALES = ["en", "zh"] as const;

export type Locale = (typeof LOCALES)[number];

export type Period = "morning" | "afternoon";

export type DayType = "weekday" | "weekend";

export type BookingStatus = "pending" | "confirmed" | "declined" | "cancelled";

export interface TimeWindow {
  enabled: boolean;
  start: string;
  end: string;
}

export interface Availability {
  weekday: TimeWindow;
  weekend: TimeWindow;
}

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface PeriodBounds {
  start: Date;
  end: Date;
}

export type ArrivalValidationError =
  | "BOOKING_EXPIRED"
  | "OUTSIDE_WINDOW"
  | "IN_PAST"
  | null;
