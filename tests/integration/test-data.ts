import { randomUUID } from "node:crypto";
import { DateTime } from "luxon";
import { getAdminDb } from "@/lib/server/firebase-admin";
import { bookerLockId, slotLockId } from "@/lib/server/ids";
import type { BookingRecord } from "@/lib/server/bookings";
import type { ProviderRecord, ServiceRecord } from "@/lib/server/providers";
import type { BookingStatus, Period, TimeWindow } from "@/lib/domain/types";

export const TORONTO = "America/Toronto";

export function nextWeekday(): string {
  let date = DateTime.now().setZone(TORONTO).plus({ days: 1 });
  while (date.weekday > 5) date = date.plus({ days: 1 });
  return date.toISODate()!;
}

export function isoYesterday(): string {
  return DateTime.now().setZone(TORONTO).minus({ days: 1 }).toISODate()!;
}

export async function seedProviderRecord(
  uid: string,
  overrides: Partial<Omit<ProviderRecord, "services">> & {
    services?: Array<Partial<ServiceRecord> & { id: string }>;
  } = {},
): Promise<ProviderRecord> {
  const defaultService: ServiceRecord = {
    id: "svc-main",
    category: "cleaning",
    serviceTitle: "Home cleaning",
    description: "A careful clean for busy neighbours.",
    priceCents: 5500,
    currency: "CAD",
    workPhotoPath: `providers/${uid}/work/photo.png`,
    workPhotoContentType: "image/png",
    serviceRadiusKm: 15,
    availability: {
      weekday: { enabled: true, start: "09:00", end: "17:00" },
      weekend: { enabled: true, start: "10:00", end: "16:00" },
    },
    ratingSum: 0,
    ratingCount: 0,
    ratingAvg: 0,
    createdAt: new Date("2026-12-01T12:00:00Z"),
    updatedAt: new Date("2026-12-01T12:00:00Z"),
  };
  const { services: serviceOverrides, ...sharedOverrides } = overrides;
  const data: ProviderRecord = {
    uid,
    displayName: "Maya Rivera",
    contactEmail: `${uid}@example.com`,
    locale: "en",
    serviceLocation: {
      input: "123 King St W, Toronto, ON",
      formattedAddress: "123 King St W, Toronto, ON, Canada",
      lat: 43.6487,
      lng: -79.3832,
    },
    locationPrecision: "ROOFTOP",
    services: serviceOverrides
      ? serviceOverrides.map((service, index) => ({
          ...defaultService,
          ...service,
          id: service.id || `svc-${index + 1}`,
        }))
      : [defaultService],
    revision: 1,
    createdAt: new Date("2026-12-01T12:00:00Z"),
    updatedAt: new Date("2026-12-01T12:00:00Z"),
    ...sharedOverrides,
  };
  await getAdminDb().collection("providers").doc(uid).set(data);
  return data;
}

export async function seedUserRecord(
  uid: string,
  displayName: string,
): Promise<void> {
  await getAdminDb().collection("users").doc(uid).set({
    uid,
    displayName,
    email: `${uid}@example.com`,
    photoUrl: null,
    locale: "en",
    createdAt: new Date("2026-12-01T12:00:00Z"),
    updatedAt: new Date("2026-12-01T12:00:00Z"),
  });
}

export async function seedBookingRecord(options: {
  id?: string;
  providerId: string;
  serviceId?: string;
  bookerId: string;
  date: string;
  period?: Period;
  status?: BookingStatus;
  availabilitySnapshot?: TimeWindow;
  arrivalTime?: string;
  withLocks?: boolean;
  photoPath?: string;
  photoContentType?: BookingRecord["photoContentType"];
}): Promise<string> {
  const id = options.id ?? randomUUID();
  const period = options.period ?? "morning";
  const data: BookingRecord = {
    providerId: options.providerId,
    serviceId: options.serviceId ?? "svc-main",
    bookerId: options.bookerId,
    serviceSnapshot: {
      title: "Home cleaning",
      category: "cleaning",
      priceCents: 5500,
      currency: "CAD",
      providerName: "Maya Rivera",
    },
    date: options.date,
    period,
    status: options.status ?? "pending",
    availabilitySnapshot: options.availabilitySnapshot ?? {
      enabled: true,
      start: "09:00",
      end: "17:00",
    },
    contact: {
      bookerName: "Alex Chen",
      email: "alex@example.com",
      phone: "+1 (416) 555-0100",
      address: "123 King St W, Toronto, ON",
      doorNumber: "Unit 7",
    },
    serviceLocation: {
      lat: 43.6487,
      lng: -79.3832,
      formattedAddress: "123 King St W, Toronto, ON M5H 1A1, Canada",
    },
    ...(options.photoPath
      ? {
          photoPath: options.photoPath,
          ...(options.photoContentType
            ? { photoContentType: options.photoContentType }
            : {}),
        }
      : {}),
    ...(options.arrivalTime ? { arrivalTime: options.arrivalTime } : {}),
    createdAt: new Date("2026-12-01T12:00:00Z"),
    updatedAt: new Date("2026-12-01T12:00:00Z"),
  };
  const db = getAdminDb();
  await db.collection("bookings").doc(id).set(data);
  if (options.withLocks ?? true) {
    await Promise.all([
      db
        .collection("slotLocks")
        .doc(slotLockId(options.providerId, options.date, period))
        .set({
          bookingId: id,
          providerId: options.providerId,
          bookerId: options.bookerId,
          date: options.date,
          period,
          createdAt: new Date(),
        }),
      db
        .collection("bookerLocks")
        .doc(bookerLockId(options.bookerId, options.date, period))
        .set({
          bookingId: id,
          providerId: options.providerId,
          bookerId: options.bookerId,
          date: options.date,
          period,
          createdAt: new Date(),
        }),
    ]);
  }
  return id;
}
