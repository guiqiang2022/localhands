import { DateTime } from "luxon";
import {
  bookablePeriods,
  candidateArrivalTimes,
  isBookingDateAllowed,
  periodBounds,
  validateArrivalTime,
  windowForDate,
} from "@/lib/domain/availability";
import type { CategoryId } from "@/lib/domain/categories";
import { haversineKm } from "@/lib/domain/geo";
import type { ImageMimeType } from "@/lib/domain/image";
import type {
  BookingStatus,
  Period,
  TimeWindow,
} from "@/lib/domain/types";
import type {
  BookingActionInput,
  BookingCreateInput,
} from "@/lib/domain/validation";
import { bookingClockConfig } from "./availability-service";
import { getAdminDb } from "./firebase-admin";
import { getDefaultGeocoder } from "./geocoder";
import { ApiError } from "./http";
import { bookerLockId, slotLockId } from "./ids";
import type { ProviderRecord } from "./providers";
import { bookingPhotoPath, deleteImage, saveImage } from "./storage";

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
  serviceId: string;
  bookerId: string;
  serviceSnapshot: BookingServiceSnapshot;
  date: string;
  period: Period;
  status: BookingStatus;
  availabilitySnapshot: TimeWindow;
  contact: BookingContact;
  serviceLocation: BookingServiceLocation;
  photoPath?: string;
  photoContentType?: ImageMimeType;
  arrivalTime?: string | null;
  confirmedAt?: unknown;
  declinedAt?: unknown;
  cancelledAt?: unknown;
  noticeSeq?: number;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface BookingView {
  id: string;
  providerId: string;
  serviceId: string;
  bookerId: string;
  serviceSnapshot: BookingServiceSnapshot;
  hasPhoto: boolean;
  date: string;
  period: Period;
  status: BookingStatus;
  arrivalTime: string | null;
  contact: BookingContact;
  createdAt: string | null;
  updatedAt: string | null;
  arrivalOptions: string[];
  canConfirm: boolean;
  canDecline: boolean;
  canCancel: boolean;
  canReschedule: boolean;
  canReview: boolean;
  providerContact: {
    name: string;
    email: string;
    phone: string | null;
  } | null;
  reviewed: boolean;
  expired: boolean;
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
    serviceId: data.serviceId,
    bookerId: data.bookerId,
    serviceSnapshot: data.serviceSnapshot,
    hasPhoto: Boolean(data.photoPath),
    date: data.date,
    period: data.period,
    status: data.status,
    arrivalTime: data.arrivalTime ?? null,
    contact: data.contact,
    createdAt: isoDate(data.createdAt),
    updatedAt: isoDate(data.updatedAt),
    arrivalOptions: [],
    canConfirm: false,
    canDecline: false,
    canCancel: false,
    canReschedule: false,
    canReview: false,
    providerContact: null,
    reviewed: false,
    expired: false,
  };
}

export interface PreparedBookingPhoto {
  bytes: Uint8Array;
  contentType: ImageMimeType;
}

export async function createBooking(
  bookerId: string,
  input: BookingCreateInput,
  photo?: PreparedBookingPhoto,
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
  const photoPath = photo
    ? bookingPhotoPath(bookingRef.id, photo.contentType)
    : undefined;
  if (photo && photoPath) {
    await saveImage(photoPath, photo.bytes, photo.contentType);
  }

  try {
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
    const service = provider.services.find(
      (candidate) => candidate.id === input.serviceId,
    );
    if (!service) {
      throw new ApiError("SERVICE_NOT_FOUND", 404, "serviceId");
    }
    const now = new Date();
    const { timeZone, leadMinutes } = bookingClockConfig();

    if (!isBookingDateAllowed(input.date, now, timeZone)) {
      throw new ApiError("DATE_IN_PAST", 400, "date");
    }
    if (
      !bookablePeriods(
        input.date,
        service.availability,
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
    if (distanceKm > service.serviceRadiusKm) {
      throw new ApiError("OUTSIDE_SERVICE_AREA", 400, "address");
    }

    const window = windowForDate(service.availability, input.date);
    const { note, ...contactBase } = input;
    const contact: BookingContact = {
      ...contactBase,
      ...(note ? { note } : {}),
    };
    const serviceSnapshot: BookingServiceSnapshot = {
      title: service.serviceTitle,
      category: service.category,
      ...(service.customCategory
        ? { customCategory: service.customCategory }
        : {}),
      priceCents: service.priceCents,
      currency: service.currency,
      providerName: provider.displayName,
    };

    const booking: BookingRecord = {
      providerId: input.providerId,
      serviceId: input.serviceId,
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
      ...(photo && photoPath
        ? { photoPath, photoContentType: photo.contentType }
        : {}),
      createdAt: now,
      updatedAt: now,
      noticeSeq: 1,
    };

    transaction.set(bookingRef, booking);
    transaction.set(providerLockRef, {
      bookingId: bookingRef.id,
      providerId: input.providerId,
      serviceId: input.serviceId,
      bookerId,
      date: input.date,
      period: input.period,
      createdAt: now,
    });
    transaction.set(bookerLockRef, {
      bookingId: bookingRef.id,
      providerId: input.providerId,
      serviceId: input.serviceId,
      bookerId,
      date: input.date,
      period: input.period,
      createdAt: now,
    });
    });
  } catch (error) {
    if (photoPath) {
      try {
        const snapshot = await bookingRef.get();
        if (!snapshot.exists) await deleteImage(photoPath);
      } catch (cleanupError) {
        console.error("Failed to clean up staged booking photo", {
          bookingId: bookingRef.id,
          cleanupError,
        });
      }
    }
    throw error;
  }

  return { bookingId: bookingRef.id };
}

export async function transitionBooking(
  actorId: string,
  bookingId: string,
  input: BookingActionInput,
  fixedNow?: Date,
): Promise<void> {
  const db = getAdminDb();
  const { timeZone } = bookingClockConfig();
  const bookingRef = db.collection("bookings").doc(bookingId);

  await db.runTransaction(async (transaction) => {
    // Evaluate the deadline on every attempt, including Firestore retries that
    // may happen after a period boundary has passed.
    const now = fixedNow ?? new Date();
    const snapshot = await transaction.get(bookingRef);
    if (!snapshot.exists) throw new ApiError("NOT_FOUND", 404);
    const booking = snapshot.data() as BookingRecord;
    const bounds = periodBounds(booking.date, booking.period, timeZone);
    const nextNoticeSeq = (booking.noticeSeq ?? 0) + 1;

    if (input.action === "confirm") {
      if (actorId !== booking.providerId) {
        throw new ApiError("FORBIDDEN", 403);
      }
      if (booking.status !== "pending") {
        throw new ApiError("INVALID_TRANSITION", 409);
      }
      if (now.getTime() >= bounds.end.getTime()) {
        throw new ApiError("BOOKING_EXPIRED", 409);
      }

      const hasFutureArrival = candidateArrivalTimes(
        booking.availabilitySnapshot,
        booking.period,
      ).some((time) => {
        const instant = DateTime.fromISO(`${booking.date}T${time}`, {
          zone: timeZone,
        });
        return instant.isValid && instant.toMillis() > now.getTime();
      });
      if (!hasFutureArrival) {
        throw new ApiError("NO_ARRIVAL_TIME_LEFT", 409);
      }

      const arrivalError = validateArrivalTime(
        booking.date,
        booking.period,
        booking.availabilitySnapshot,
        input.arrivalTime,
        now,
        timeZone,
      );
      if (arrivalError) {
        throw new ApiError(
          arrivalError,
          arrivalError === "BOOKING_EXPIRED" ? 409 : 400,
          "arrivalTime",
        );
      }

      transaction.update(bookingRef, {
        status: "confirmed",
        arrivalTime: input.arrivalTime,
        confirmedAt: now,
        updatedAt: now,
        noticeSeq: nextNoticeSeq,
      });
      return;
    }

    if (input.action === "decline") {
      if (actorId !== booking.providerId) {
        throw new ApiError("FORBIDDEN", 403);
      }
      if (booking.status !== "pending") {
        throw new ApiError("INVALID_TRANSITION", 409);
      }
      if (now.getTime() >= bounds.end.getTime()) {
        throw new ApiError("BOOKING_EXPIRED", 409);
      }
      transaction.update(bookingRef, {
        status: "declined",
        declinedAt: now,
        updatedAt: now,
      });
      transaction.delete(
        db
          .collection("slotLocks")
          .doc(slotLockId(booking.providerId, booking.date, booking.period)),
      );
      transaction.delete(
        db
          .collection("bookerLocks")
          .doc(bookerLockId(booking.bookerId, booking.date, booking.period)),
      );
      return;
    }

    if (actorId !== booking.bookerId) {
      throw new ApiError("FORBIDDEN", 403);
    }
    if (booking.status !== "pending" && booking.status !== "confirmed") {
      throw new ApiError("INVALID_TRANSITION", 409);
    }

    if (input.action === "reschedule") {
      if (
        booking.status === "confirmed" &&
        now.getTime() >= bounds.start.getTime()
      ) {
        throw new ApiError("RESCHEDULE_TOO_LATE", 409);
      }
      if (input.date === booking.date && input.period === booking.period) {
        throw new ApiError("SAME_SLOT", 400, "period");
      }
      if (!isBookingDateAllowed(input.date, now, timeZone)) {
        throw new ApiError("DATE_IN_PAST", 400, "date");
      }

      const providerRef = db.collection("providers").doc(booking.providerId);
      const nextProviderLockRef = db
        .collection("slotLocks")
        .doc(slotLockId(booking.providerId, input.date, input.period));
      const nextBookerLockRef = db
        .collection("bookerLocks")
        .doc(bookerLockId(booking.bookerId, input.date, input.period));
      const [providerSnapshot, nextProviderLock, nextBookerLock] =
        await Promise.all([
          transaction.get(providerRef),
          transaction.get(nextProviderLockRef),
          transaction.get(nextBookerLockRef),
        ]);
      if (!providerSnapshot.exists) {
        throw new ApiError("PROVIDER_NOT_FOUND", 404);
      }
      if (nextProviderLock.exists) {
        throw new ApiError("SLOT_TAKEN", 409, "period");
      }
      if (nextBookerLock.exists) {
        throw new ApiError("BOOKER_BUSY", 409, "period");
      }
      const provider = providerSnapshot.data() as ProviderRecord;
      const service = provider.services.find(
        (candidate) => candidate.id === booking.serviceId,
      );
      if (!service) throw new ApiError("SERVICE_NOT_FOUND", 409);
      if (
        !bookablePeriods(
          input.date,
          service.availability,
          now,
          timeZone,
          bookingClockConfig().leadMinutes,
        ).includes(input.period)
      ) {
        throw new ApiError("SLOT_NOT_OFFERED", 400, "period");
      }

      const wasConfirmed = booking.status === "confirmed";
      transaction.update(bookingRef, {
        date: input.date,
        period: input.period,
        availabilitySnapshot: windowForDate(
          service.availability,
          input.date,
        ),
        status: "pending",
        ...(wasConfirmed ? { arrivalTime: null, confirmedAt: null } : {}),
        updatedAt: now,
        noticeSeq: nextNoticeSeq,
      });
      transaction.delete(
        db
          .collection("slotLocks")
          .doc(slotLockId(booking.providerId, booking.date, booking.period)),
      );
      transaction.delete(
        db
          .collection("bookerLocks")
          .doc(bookerLockId(booking.bookerId, booking.date, booking.period)),
      );
      transaction.set(nextProviderLockRef, {
        bookingId,
        providerId: booking.providerId,
        serviceId: booking.serviceId,
        bookerId: booking.bookerId,
        date: input.date,
        period: input.period,
        createdAt: now,
      });
      transaction.set(nextBookerLockRef, {
        bookingId,
        providerId: booking.providerId,
        serviceId: booking.serviceId,
        bookerId: booking.bookerId,
        date: input.date,
        period: input.period,
        createdAt: now,
      });
      return;
    }

    if (now.getTime() >= bounds.start.getTime()) {
      throw new ApiError("CANCEL_TOO_LATE", 409);
    }
    transaction.update(bookingRef, {
      status: "cancelled",
      arrivalTime: null,
      cancelledAt: now,
      updatedAt: now,
      noticeSeq: nextNoticeSeq,
    });
    transaction.delete(
      db
        .collection("slotLocks")
        .doc(slotLockId(booking.providerId, booking.date, booking.period)),
    );
    transaction.delete(
      db
        .collection("bookerLocks")
        .doc(bookerLockId(booking.bookerId, booking.date, booking.period)),
    );
  });
}

export async function listBookings(
  uid: string,
  role: "booker" | "provider",
  now: Date = new Date(),
): Promise<BookingView[]> {
  const db = getAdminDb();
  const { timeZone } = bookingClockConfig();
  const field = role === "booker" ? "bookerId" : "providerId";
  const snapshot = await db.collection("bookings").where(field, "==", uid).get();

  const views = await Promise.all(
    snapshot.docs.map(async (doc) => {
      const booking = doc.data() as BookingRecord;
      const bounds = periodBounds(booking.date, booking.period, timeZone);
      const expired =
        booking.status === "pending" && now.getTime() >= bounds.end.getTime();
      const pendingOpen = booking.status === "pending" && !expired;

      let arrivalOptions: string[] = [];
      if (role === "provider" && pendingOpen) {
        arrivalOptions = candidateArrivalTimes(
          booking.availabilitySnapshot,
          booking.period,
        ).filter((time) => {
          const instant = DateTime.fromISO(`${booking.date}T${time}`, {
            zone: timeZone,
          });
          return instant.isValid && instant.toMillis() > now.getTime();
        });
      }

      const review = await db.collection("reviews").doc(doc.id).get();
      const reviewed = review.exists;
      let providerContact: BookingView["providerContact"] = null;
      if (role === "booker" && booking.status === "confirmed") {
        const providerSnapshot = await db
          .collection("providers")
          .doc(booking.providerId)
          .get();
        const provider = providerSnapshot.data() as
          | ProviderRecord
          | undefined;
        if (provider?.contactEmail) {
          providerContact = {
            name: provider.displayName,
            email: provider.contactEmail,
            phone: provider.contactPhone ?? null,
          };
        }
      }
      const bookerCanCancel =
        role === "booker" &&
        (booking.status === "pending" || booking.status === "confirmed") &&
        now.getTime() < bounds.start.getTime();
      const bookerCanReschedule =
        role === "booker" &&
        (booking.status === "pending" ||
          (booking.status === "confirmed" &&
            now.getTime() < bounds.start.getTime()));
      return {
        ...toBookingView(doc.id, booking),
        arrivalOptions,
        canConfirm:
          role === "provider" && pendingOpen && arrivalOptions.length > 0,
        canDecline: role === "provider" && pendingOpen,
        canCancel: bookerCanCancel,
        canReschedule: bookerCanReschedule,
        canReview:
          role === "booker" &&
          booking.status === "confirmed" &&
          now.getTime() >= bounds.end.getTime() &&
          !reviewed,
        providerContact,
        reviewed,
        expired,
      } satisfies BookingView;
    }),
  );

  return views.sort(
      (a, b) =>
        b.date.localeCompare(a.date) ||
        (b.createdAt ?? "").localeCompare(a.createdAt ?? ""),
    );
}
