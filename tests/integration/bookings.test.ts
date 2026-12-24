import { DateTime } from "luxon";
import { beforeEach, describe, expect, it } from "vitest";
import { GET, POST } from "@/app/api/bookings/route";
import { getAdminDb } from "@/lib/server/firebase-admin";
import { bookerLockId, slotLockId } from "@/lib/server/ids";
import type { ProviderRecord } from "@/lib/server/providers";
import type { TestUser } from "./helpers";
import { resetEmulator, signUpTestUser } from "./helpers";

const TZ = "America/Toronto";

function nextWeekday(): string {
  let date = DateTime.now().setZone(TZ).plus({ days: 1 });
  while (date.weekday > 5) date = date.plus({ days: 1 });
  return date.toISODate()!;
}

async function seedProvider(
  uid: string,
  overrides: Partial<ProviderRecord> = {},
): Promise<ProviderRecord> {
  const data: ProviderRecord = {
    uid,
    displayName: `Provider ${uid}`,
    contactEmail: `${uid}@example.com`,
    locale: "en",
    category: "cleaning",
    serviceTitle: "Home cleaning",
    description: "A careful clean for busy neighbours.",
    priceCents: 5500,
    currency: "CAD",
    workPhotoPath: `providers/${uid}/work/photo.png`,
    workPhotoContentType: "image/png",
    serviceLocation: {
      input: "123 King St W, Toronto, ON",
      formattedAddress: "123 King St W, Toronto, ON, Canada",
      lat: 43.6487,
      lng: -79.3832,
    },
    locationPrecision: "ROOFTOP",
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
    ...overrides,
  };
  await getAdminDb().collection("providers").doc(uid).set(data);
  return data;
}

function payload(
  providerId: string,
  date: string,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    providerId,
    date,
    period: "morning",
    bookerName: "Alex Chen",
    email: "alex@example.com",
    phone: "+1 (416) 555-0100",
    address: "123 King St W, Toronto, ON",
    doorNumber: "Unit 7",
    note: "Call when you arrive.",
    ...overrides,
  };
}

function postBooking(
  tester: TestUser,
  body: Record<string, unknown>,
): Promise<Response> {
  return POST(
    new Request("http://localhost:3000/api/bookings", {
      method: "POST",
      headers: tester.headers,
      body: JSON.stringify(body),
    }),
  );
}

function getBookings(tester: TestUser, role: string): Promise<Response> {
  return GET(
    new Request(`http://localhost:3000/api/bookings?role=${role}`, {
      headers: tester.headers,
    }),
  );
}

describe("booking creation", () => {
  beforeEach(async () => {
    await resetEmulator();
  });

  it("creates a pending booking with snapshots and both deterministic locks", async () => {
    const booker = await signUpTestUser("Alex Chen");
    await seedProvider("provider-1");
    const date = nextWeekday();

    const response = await postBooking(booker, payload("provider-1", date));
    expect(response.status).toBe(201);
    const { bookingId } = (await response.json()) as { bookingId: string };
    expect(bookingId).toBeTruthy();

    const booking = await getAdminDb()
      .collection("bookings")
      .doc(bookingId)
      .get();
    expect(booking.exists).toBe(true);
    expect(booking.data()).toMatchObject({
      providerId: "provider-1",
      bookerId: booker.uid,
      date,
      period: "morning",
      status: "pending",
      serviceSnapshot: {
        title: "Home cleaning",
        category: "cleaning",
        priceCents: 5500,
        currency: "CAD",
        providerName: "Provider provider-1",
      },
      contact: {
        bookerName: "Alex Chen",
        email: "alex@example.com",
        phone: "+1 (416) 555-0100",
        address: "123 King St W, Toronto, ON",
        doorNumber: "Unit 7",
        note: "Call when you arrive.",
      },
      availabilitySnapshot: {
        enabled: true,
        start: "09:00",
        end: "17:00",
      },
      serviceLocation: {
        lat: 43.6487,
        lng: -79.3832,
        formattedAddress: "123 King St W, Toronto, ON M5H 1A1, Canada",
      },
    });
    expect(booking.data()?.createdAt).toBeTruthy();

    const providerLock = await getAdminDb()
      .collection("slotLocks")
      .doc(slotLockId("provider-1", date, "morning"))
      .get();
    expect(providerLock.exists).toBe(true);
    expect(providerLock.data()).toMatchObject({
      bookingId,
      providerId: "provider-1",
      bookerId: booker.uid,
      date,
      period: "morning",
    });
    const bookerLock = await getAdminDb()
      .collection("bookerLocks")
      .doc(bookerLockId(booker.uid, date, "morning"))
      .get();
    expect(bookerLock.exists).toBe(true);
    expect(bookerLock.data()?.bookingId).toBe(bookingId);

    const availability = await getAdminDb()
      .collection("slotLocks")
      .doc(slotLockId("provider-1", date, "morning"))
      .get();
    expect(availability.exists).toBe(true);
  });

  it("lets exactly one of two parallel requests win the same provider slot", async () => {
    await seedProvider("provider-1");
    const [first, second] = await Promise.all([
      signUpTestUser("First"),
      signUpTestUser("Second"),
    ]);
    const date = nextWeekday();

    const responses = await Promise.all([
      postBooking(first, payload("provider-1", date)),
      postBooking(second, payload("provider-1", date)),
    ]);
    expect(responses.map((response) => response.status).sort()).toEqual([
      201, 409,
    ]);
    const rejected = responses.find((response) => response.status === 409)!;
    expect(await rejected.json()).toEqual({
      error: { code: "SLOT_TAKEN" },
    });

    const bookings = await getAdminDb()
      .collection("bookings")
      .where("providerId", "==", "provider-1")
      .get();
    expect(bookings.size).toBe(1);
    const lock = await getAdminDb()
      .collection("slotLocks")
      .doc(slotLockId("provider-1", date, "morning"))
      .get();
    expect(lock.data()?.bookingId).toBe(bookings.docs[0].id);
  });

  it("prevents the same booker from holding two providers at one date and period", async () => {
    await seedProvider("provider-1");
    await seedProvider("provider-2");
    const booker = await signUpTestUser("Alex Chen");
    const date = nextWeekday();

    const first = await postBooking(booker, payload("provider-1", date));
    expect(first.status).toBe(201);
    const firstBody = (await first.json()) as { bookingId: string };

    const second = await postBooking(booker, payload("provider-2", date));
    expect(second.status).toBe(409);
    expect(await second.json()).toEqual({
      error: { code: "BOOKER_BUSY" },
    });

    const db = getAdminDb();
    expect(
      (
        await db
          .collection("bookings")
          .where("providerId", "==", "provider-2")
          .get()
      ).size,
    ).toBe(0);
    expect(
      (
        await db
          .collection("slotLocks")
          .doc(slotLockId("provider-2", date, "morning"))
          .get()
      ).exists,
    ).toBe(false);
    expect(
      (
        await db
          .collection("bookerLocks")
          .doc(bookerLockId(booker.uid, date, "morning"))
          .get()
      ).data()?.bookingId,
    ).toBe(firstBody.bookingId);
  });

  it("rejects self-booking, out-of-area service, unoffered periods, and past dates without writing locks", async () => {
    const date = nextWeekday();
    const owner = await signUpTestUser("Owner");
    await seedProvider(owner.uid);
    const own = await postBooking(owner, payload(owner.uid, date));
    expect(own.status).toBe(400);
    expect(await own.json()).toMatchObject({ error: { code: "SELF_BOOKING" } });

    const booker = await signUpTestUser("Alex Chen");
    await seedProvider("small-radius", { serviceRadiusKm: 1 });
    const far = await postBooking(
      booker,
      payload("small-radius", date, { address: "M5V 2T6" }),
    );
    expect(far.status).toBe(400);
    expect(await far.json()).toMatchObject({
      error: { code: "OUTSIDE_SERVICE_AREA", field: "address" },
    });

    await seedProvider("afternoon-only", {
      availability: {
        weekday: { enabled: true, start: "14:00", end: "18:00" },
        weekend: { enabled: true, start: "10:00", end: "16:00" },
      },
    });
    const notOffered = await postBooking(
      booker,
      payload("afternoon-only", date, { period: "morning" }),
    );
    expect(notOffered.status).toBe(400);
    expect(await notOffered.json()).toMatchObject({
      error: { code: "SLOT_NOT_OFFERED", field: "period" },
    });

    const yesterday = DateTime.now()
      .setZone(TZ)
      .minus({ days: 1 })
      .toISODate()!;
    const past = await postBooking(
      booker,
      payload("afternoon-only", yesterday),
    );
    expect(past.status).toBe(400);
    expect(await past.json()).toMatchObject({
      error: { code: "DATE_IN_PAST", field: "date" },
    });

    expect(
      (
        await getAdminDb()
          .collection("bookings")
          .where("bookerId", "==", booker.uid)
          .get()
      ).size,
    ).toBe(0);
  });
});

describe("booking lists and visibility", () => {
  beforeEach(async () => {
    await resetEmulator();
  });

  it("shows each account only its booked or received rows, with contact details", async () => {
    const providerUser = await signUpTestUser("Maya Provider");
    const booker = await signUpTestUser("Alex Bookish");
    const stranger = await signUpTestUser("Sam Stranger");
    await seedProvider(providerUser.uid);
    const date = nextWeekday();

    const created = await postBooking(
      booker,
      payload(providerUser.uid, date),
    );
    expect(created.status).toBe(201);
    const { bookingId } = (await created.json()) as { bookingId: string };

    const bookerResponse = await getBookings(booker, "booker");
    expect(bookerResponse.status).toBe(200);
    const bookerList = (await bookerResponse.json()) as {
      role: string;
      bookings: Array<Record<string, unknown>>;
    };
    expect(bookerList.role).toBe("booker");
    expect(bookerList.bookings).toHaveLength(1);
    expect(bookerList.bookings[0]).toMatchObject({
      id: bookingId,
      date,
      period: "morning",
      status: "pending",
      contact: {
        bookerName: "Alex Chen",
        phone: "+1 (416) 555-0100",
        doorNumber: "Unit 7",
      },
    });

    const providerResponse = await getBookings(providerUser, "provider");
    expect(providerResponse.status).toBe(200);
    const providerList = (await providerResponse.json()) as {
      role: string;
      bookings: Array<Record<string, unknown>>;
    };
    expect(providerList.role).toBe("provider");
    expect(providerList.bookings).toHaveLength(1);
    expect(providerList.bookings[0]).toMatchObject({
      id: bookingId,
      contact: {
        phone: "+1 (416) 555-0100",
        doorNumber: "Unit 7",
        address: "123 King St W, Toronto, ON",
      },
    });

    expect(
      ((await (await getBookings(stranger, "booker")).json()) as {
        bookings: unknown[];
      }).bookings,
    ).toHaveLength(0);
    expect(
      ((await (await getBookings(stranger, "provider")).json()) as {
        bookings: unknown[];
      }).bookings,
    ).toHaveLength(0);
  });

  it("requires auth and validates the role parameter", async () => {
    const unauthorized = await GET(
      new Request("http://localhost:3000/api/bookings?role=booker"),
    );
    expect(unauthorized.status).toBe(401);

    const tester = await signUpTestUser();
    const invalid = await getBookings(tester, "admin");
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toEqual({
      error: { code: "INVALID_INPUT", field: "role" },
    });
  });
});
