import {
  bookablePeriods,
  isBookingDateAllowed,
  windowForDate,
} from "@/lib/domain/availability";
import type { CategoryId } from "@/lib/domain/categories";
import { haversineKm } from "@/lib/domain/geo";
import type {
  BookingStatus,
  Period,
  TimeWindow,
} from "@/lib/domain/types";
import type { BookingCreateInput } from "@/lib/domain/validation";
import { bookingClockConfig } from "./availability-service";
import { getAdminDb } from "./firebase-admin";
import { getDefaultGeocoder } from "./geocoder";
import { ApiError } from "./http";
import { bookerLockId, slotLockId } from "./ids";
import type { ProviderRecord } from "./providers";

export { bookerLockId, slotLockId } from "./ids";

export interface BookingServiceSnapshot {
  title: string;
  category: CategoryId;
  customCategory?: string;
  priceCents: number;
  currency: string;
  providerName: string;
}

export interface BookingContact {
  bookerName: string;
  email: string;
  phone: string;
  address: string;
  doorNumber: string;
  note?: string;
}

export interface BookingServiceLocation {
  lat: number;
  lng: number;
  formattedAddress: string;
}

export interface BookingRecord {
  providerId: string;
  bookerId: string;
  serviceSnapshot: BookingServiceSnapshot;
  date: string;
  period: Period;
  status: BookingStatus;
  availabilitySnapshot: TimeWindow;
  contact: BookingContact;
  serviceLocation: BookingServiceLocation;
  arrivalTime?: string | null;
  confirmedAt?: unknown;
  declinedAt?: unknown;
  cancelledAt?: unknown;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface BookingView {
  id: string;
  providerId: string;
  bookerId: string;
  serviceSnapshot: BookingServiceSnapshot;
  date: string;
  period: Period;
  status: BookingStatus;
  arrivalTime: string | null;
  contact: BookingContact;
  createdAt: string | null;
  updatedAt: string | null;
}

function isoDate(value: unknown): string | null {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string") return value;
  if (
    value &&
    typeof value === "object" &&
    "toDate" in value &&
    typeof value.toDate === "function"
  ) {
    return value.toDate().toISOString();
  }
  return null;
}

export function toBookingView(id: string, data: BookingRecord): BookingView {
  return {
    id,
    providerId: data.providerId,
    bookerId: data.bookerId,
    serviceSnapshot: data.serviceSnapshot,
    date: data.date,
    period: data.period,
    status: data.status,
    arrivalTime: data.arrivalTime ?? null,
    contact: data.contact,
    createdAt: isoDate(data.createdAt),
    updatedAt: isoDate(data.updatedAt),
  };
}

export async function createBooking(
  bookerId: string,
  input: BookingCreateInput,
): Promise<{ bookingId: string }> {
  const geocoder = getDefaultGeocoder();
  const serviceLocation = await geocoder.geocode(input.address);
  if (!serviceLocation) {
    throw new ApiError("ADDRESS_NOT_FOUND", 400, "address");
  }

  const db = getAdminDb();
  const providerRef = db.collection("providers").doc(input.providerId);
  const providerLockRef = db
    .collection("slotLocks")
    .doc(slotLockId(input.providerId, input.date, input.period));
  const bookerLockRef = db
    .collection("bookerLocks")
    .doc(bookerLockId(bookerId, input.date, input.period));
  const bookingRef = db.collection("bookings").doc();

  await db.runTransaction(async (transaction) => {
    const [providerSnapshot, providerLock, bookerLock] = await Promise.all([
      transaction.get(providerRef),
      transaction.get(providerLockRef),
      transaction.get(bookerLockRef),
    ]);

    if (!providerSnapshot.exists) {
      throw new ApiError("PROVIDER_NOT_FOUND", 404, "providerId");
    }
    if (providerSnapshot.id === bookerId) {
      throw new ApiError("SELF_BOOKING", 400, "providerId");
    }
    if (providerLock.exists) throw new ApiError("SLOT_TAKEN", 409);
    if (bookerLock.exists) throw new ApiError("BOOKER_BUSY", 409);

    const provider = providerSnapshot.data() as ProviderRecord;
    const now = new Date();
    const { timeZone, leadMinutes } = bookingClockConfig();

    if (!isBookingDateAllowed(input.date, now, timeZone)) {
      throw new ApiError("DATE_IN_PAST", 400, "date");
    }
    if (
      !bookablePeriods(
        input.date,
        provider.availability,
        now,
        timeZone,
        leadMinutes,
      ).includes(input.period)
    ) {
      throw new ApiError("SLOT_NOT_OFFERED", 400, "period");
    }

    const distanceKm = haversineKm(
      { lat: serviceLocation.lat, lng: serviceLocation.lng },
      {
        lat: provider.serviceLocation.lat,
        lng: provider.serviceLocation.lng,
      },
    );
    if (distanceKm > provider.serviceRadiusKm) {
      throw new ApiError("OUTSIDE_SERVICE_AREA", 400, "address");
    }

    const window = windowForDate(provider.availability, input.date);
    const { note, ...contactBase } = input;
    const contact: BookingContact = {
      ...contactBase,
      ...(note ? { note } : {}),
    };
    const serviceSnapshot: BookingServiceSnapshot = {
      title: provider.serviceTitle,
      category: provider.category,
      ...(provider.customCategory
        ? { customCategory: provider.customCategory }
        : {}),
      priceCents: provider.priceCents,
      currency: provider.currency,
      providerName: provider.displayName,
    };

    const booking: BookingRecord = {
      providerId: input.providerId,
      bookerId,
      serviceSnapshot,
      date: input.date,
      period: input.period,
      status: "pending",
      availabilitySnapshot: window,
      contact,
      serviceLocation: {
        lat: serviceLocation.lat,
        lng: serviceLocation.lng,
        formattedAddress: serviceLocation.formattedAddress,
      },
      createdAt: now,
      updatedAt: now,
    };

    transaction.set(bookingRef, booking);
    transaction.set(providerLockRef, {
      bookingId: bookingRef.id,
      providerId: input.providerId,
      bookerId,
      date: input.date,
      period: input.period,
      createdAt: now,
    });
    transaction.set(bookerLockRef, {
      bookingId: bookingRef.id,
      providerId: input.providerId,
      bookerId,
      date: input.date,
      period: input.period,
      createdAt: now,
    });
  });

  return { bookingId: bookingRef.id };
}

export async function listBookings(
  uid: string,
  role: "booker" | "provider",
): Promise<BookingView[]> {
  const field = role === "booker" ? "bookerId" : "providerId";
  const snapshot = await getAdminDb()
    .collection("bookings")
    .where(field, "==", uid)
    .get();

  return snapshot.docs
    .map((doc) => toBookingView(doc.id, doc.data() as BookingRecord))
    .sort(
      (a, b) =>
        b.date.localeCompare(a.date) ||
        (b.createdAt ?? "").localeCompare(a.createdAt ?? ""),
    );
}
