import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { DateTime } from "luxon";
import { applyE2EEnv, PROJECT_ID } from "./env";

applyE2EEnv();

if (getApps().length === 0) {
  initializeApp({
    projectId: PROJECT_ID,
    storageBucket: `${PROJECT_ID}.firebasestorage.app`,
  });
}

export const e2eDb = getFirestore();
export const e2eAuth = getAuth();
export const TORONTO = "America/Toronto";

export async function resetE2EState(): Promise<void> {
  const results = await Promise.all([
    fetch(
      `http://127.0.0.1:8080/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`,
      { method: "DELETE" },
    ),
    fetch(`http://127.0.0.1:9099/emulator/v1/projects/${PROJECT_ID}/accounts`, {
      method: "DELETE",
    }),
  ]);
  for (const result of results) {
    if (!result.ok) throw new Error(`Emulator reset failed: ${result.status}`);
  }
  const [files] = await getStorage()
    .bucket(`${PROJECT_ID}.firebasestorage.app`)
    .getFiles();
  await Promise.all(
    files.map((file) =>
      file.delete().catch(() => {
        // A concurrent reset can already have removed an object.
      }),
    ),
  );
}

export async function createE2EUser(
  email: string,
  displayName: string,
  password: string,
): Promise<{ uid: string; email: string }> {
  const user = await e2eAuth.createUser({ email, password, displayName });
  return { uid: user.uid, email };
}

export async function getOutbox(bookingId: string): Promise<
  Array<{ kind: string; to: string; text: string; html: string; subject: string }>
> {
  const snapshot = await e2eDb
    .collection("mailOutbox")
    .where("bookingId", "==", bookingId)
    .get();
  return snapshot.docs.map((doc) => doc.data() as {
    kind: string;
    to: string;
    text: string;
    html: string;
    subject: string;
  });
}

export function nextWeekday(minDays = 2): string {
  let date = DateTime.now().setZone(TORONTO).plus({ days: minDays });
  while (date.weekday > 5) date = date.plus({ days: 1 });
  return date.toISODate()!;
}

export function yesterdayInToronto(): string {
  return DateTime.now().setZone(TORONTO).minus({ days: 1 }).toISODate()!;
}

export async function seedSecondProvider(
  uid: string,
  workPhotoPath: string,
): Promise<void> {
  await e2eDb.collection("providers").doc(uid).set({
    uid,
    displayName: "Sam Second",
    contactEmail: "sam.e2e@example.com",
    locale: "en",
    serviceLocation: {
      input: "123 King St W, Toronto, ON",
      formattedAddress: "123 King St W, Toronto, ON, Canada",
      lat: 43.6487,
      lng: -79.3832,
    },
    locationPrecision: "ROOFTOP",
    revision: 1,
    services: [
      {
        id: "svc-shelf",
        category: "handyman",
        serviceTitle: "Shelf repair",
        description: "Friendly shelf repair in your neighbourhood.",
        priceCents: 4200,
        currency: "CAD",
        workPhotoPath,
        workPhotoContentType: workPhotoPath.endsWith(".webp")
          ? "image/webp"
          : "image/png",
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
      },
    ],
    createdAt: new Date("2026-12-01T12:00:00Z"),
    updatedAt: new Date("2026-12-01T12:00:00Z"),
  });
}

export async function seedPastConfirmedBooking(input: {
  providerId: string;
  serviceId: string;
  photoPath?: string;
  photoContentType?: string;
  bookerId: string;
  bookerEmail: string;
  bookerName: string;
}): Promise<string> {
  const ref = e2eDb.collection("bookings").doc();
  const id = ref.id;
  await ref.set({
    providerId: input.providerId,
    serviceId: input.serviceId,
    bookerId: input.bookerId,
    ...(input.photoPath
      ? {
          photoPath: input.photoPath,
          ...(input.photoContentType
            ? { photoContentType: input.photoContentType }
            : {}),
        }
      : {}),
    serviceSnapshot: {
      title: "Home cleaning",
      category: "cleaning",
      priceCents: 5550,
      currency: "CAD",
      providerName: "Maya Rivera",
    },
    date: yesterdayInToronto(),
    period: "morning",
    status: "confirmed",
    arrivalTime: "10:00",
    availabilitySnapshot: { enabled: true, start: "09:00", end: "17:00" },
    contact: {
      bookerName: input.bookerName,
      email: input.bookerEmail,
      phone: "+1 (416) 555-0100",
      address: "123 King St W, Toronto, ON",
      doorNumber: "Unit 7",
    },
    serviceLocation: {
      lat: 43.6487,
      lng: -79.3832,
      formattedAddress: "123 King St W, Toronto, ON, Canada",
    },
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  return id;
}
