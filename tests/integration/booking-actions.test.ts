import { DateTime } from "luxon";
import { beforeEach, describe, expect, it } from "vitest";
import { PATCH as patchBooking } from "@/app/api/bookings/[id]/route";
import {
  createBooking,
  listBookings,
  transitionBooking,
} from "@/lib/server/bookings";
import { getAdminDb } from "@/lib/server/firebase-admin";
import { bookerLockId, slotLockId } from "@/lib/server/ids";
import type { TestUser } from "./helpers";
import { resetEmulator, signUpTestUser } from "./helpers";
import {
  TORONTO,
  nextWeekday,
  seedBookingRecord,
  seedProviderRecord,
} from "./test-data";

function patch(
  tester: TestUser,
  id: string,
  body: Record<string, unknown>,
): Promise<Response> {
  return patchBooking(
    new Request(`http://localhost:3000/api/bookings/${id}`, {
      method: "PATCH",
      headers: tester.headers,
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) },
  );
}

function datePlus(date: string, days: number): string {
  return DateTime.fromISO(date, { zone: TORONTO }).plus({ days }).toISODate()!;
}

describe("booking confirm/decline/cancel route", () => {
  beforeEach(async () => {
    await resetEmulator();
  });

  it("lets only the right provider confirm and rejects invalid arrival values", async () => {
    const provider = await signUpTestUser("Maya Provider");
    const booker = await signUpTestUser("Alex Booker");
    const stranger = await signUpTestUser("Other Provider");
    const date = nextWeekday();
    await seedProviderRecord(provider.uid);
    const id = await seedBookingRecord({
      providerId: provider.uid,
      bookerId: booker.uid,
      date,
    });
    const secondId = await seedBookingRecord({
      providerId: provider.uid,
      bookerId: booker.uid,
      date: datePlus(date, 1),
    });

    const forbiddenBooker = await patch(booker, secondId, {
      action: "confirm",
      arrivalTime: "09:30",
    });
    expect(forbiddenBooker.status).toBe(403);
    expect(await forbiddenBooker.json()).toMatchObject({
      error: { code: "FORBIDDEN" },
    });

    const forbiddenStranger = await patch(stranger, secondId, {
      action: "confirm",
      arrivalTime: "09:30",
    });
    expect(forbiddenStranger.status).toBe(403);

    const outside = await patch(provider, id, {
      action: "confirm",
      arrivalTime: "12:15",
    });
    expect(outside.status).toBe(400);
    expect(await outside.json()).toEqual({
      error: { code: "OUTSIDE_WINDOW", field: "arrivalTime" },
    });

    const confirmed = await patch(provider, id, {
      action: "confirm",
      arrivalTime: "09:30",
    });
    expect(confirmed.status).toBe(200);
    expect(await confirmed.json()).toEqual({ ok: true });
    const saved = await getAdminDb()
      .collection("bookings")
      .doc(id)
      .get();
    expect(saved.data()).toMatchObject({
      status: "confirmed",
      arrivalTime: "09:30",
    });
    expect(saved.data()?.confirmedAt).toBeTruthy();
    expect(
      (
        await getAdminDb()
          .collection("slotLocks")
          .doc(slotLockId(provider.uid, date, "morning"))
          .get()
      ).exists,
    ).toBe(true);

    const terminal = await patch(provider, id, { action: "decline" });
    expect(terminal.status).toBe(409);
    expect(await terminal.json()).toMatchObject({
      error: { code: "INVALID_TRANSITION" },
    });

    const malformed = await patch(provider, secondId, { action: "confirm" });
    expect(malformed.status).toBe(400);
    expect(await malformed.json()).toMatchObject({
      error: { code: "INVALID_INPUT", field: "arrivalTime" },
    });
  });

  it("requires auth and validates the action payload", async () => {
    const unauthorized = await patchBooking(
      new Request("http://localhost:3000/api/bookings/whatever", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "cancel" }),
      }),
      { params: Promise.resolve({ id: "whatever" }) },
    );
    expect(unauthorized.status).toBe(401);

    const tester = await signUpTestUser();
    const invalid = await patch(tester, "whatever", { action: "refund" });
    expect(invalid.status).toBe(400);
  });
});

describe("booking action clock boundaries", () => {
  beforeEach(async () => {
    await resetEmulator();
  });

  it("rejects confirm after period end, cancel at period start, past arrival, and no time left", async () => {
    const provider = await signUpTestUser("Maya Provider");
    const booker = await signUpTestUser("Alex Booker");
    const id = await seedBookingRecord({
      providerId: provider.uid,
      bookerId: booker.uid,
      date: "2026-12-24",
    });

    await expect(
      transitionBooking(
        provider.uid,
        id,
        { action: "confirm", arrivalTime: "10:00" },
        DateTime.fromISO("2026-12-24T12:00", {
          zone: TORONTO,
        }).toJSDate(),
      ),
    ).rejects.toMatchObject({ code: "BOOKING_EXPIRED" });

    await expect(
      transitionBooking(
        booker.uid,
        id,
        { action: "cancel" },
        DateTime.fromISO("2026-12-24T08:00", {
          zone: TORONTO,
        }).toJSDate(),
      ),
    ).rejects.toMatchObject({ code: "CANCEL_TOO_LATE" });

    await expect(
      transitionBooking(
        provider.uid,
        id,
        { action: "confirm", arrivalTime: "11:30" },
        DateTime.fromISO("2026-12-24T11:45", {
          zone: TORONTO,
        }).toJSDate(),
      ),
    ).rejects.toMatchObject({ code: "NO_ARRIVAL_TIME_LEFT" });

    await expect(
      transitionBooking(
        provider.uid,
        id,
        { action: "confirm", arrivalTime: "11:00" },
        DateTime.fromISO("2026-12-24T11:00", {
          zone: TORONTO,
        }).toJSDate(),
      ),
    ).rejects.toMatchObject({ code: "IN_PAST" });

    await transitionBooking(
      provider.uid,
      id,
      { action: "confirm", arrivalTime: "11:30" },
      DateTime.fromISO("2026-12-24T11:00", {
        zone: TORONTO,
      }).toJSDate(),
    );
    expect(
      (await getAdminDb().collection("bookings").doc(id).get()).data(),
    ).toMatchObject({ status: "confirmed", arrivalTime: "11:30" });
  });

  it("releases both locks on decline and on pre-start cancel so the slot can be booked again", async () => {
    const provider = await signUpTestUser("Maya Provider");
    const otherProvider = await signUpTestUser("Other Provider");
    const booker = await signUpTestUser("Alex Booker");
    const secondBooker = await signUpTestUser("Second Booker");
    await seedProviderRecord(provider.uid);
    await seedProviderRecord(otherProvider.uid);
    const date = nextWeekday();
    const input = {
      providerId: provider.uid,
      serviceId: "svc-main",
      date,
      period: "morning" as const,
      bookerName: "Alex Booker",
      email: "alex@example.com",
      phone: "+1 (416) 555-0100",
      address: "123 King St W, Toronto, ON",
      doorNumber: "Unit 7",
      note: "",
    };

    const first = await createBooking(booker.uid, input);
    await transitionBooking(provider.uid, first.bookingId, {
      action: "decline",
    });
    const declined = await getAdminDb()
      .collection("bookings")
      .doc(first.bookingId)
      .get();
    expect(declined.data()?.status).toBe("declined");
    expect(
      (
        await getAdminDb()
          .collection("slotLocks")
          .doc(slotLockId(provider.uid, date, "morning"))
          .get()
      ).exists,
    ).toBe(false);
    expect(
      (
        await getAdminDb()
          .collection("bookerLocks")
          .doc(bookerLockId(booker.uid, date, "morning"))
          .get()
      ).exists,
    ).toBe(false);

    const second = await createBooking(secondBooker.uid, {
      ...input,
      email: "second@example.com",
      phone: "+1 (416) 555-0199",
    });
    await transitionBooking(secondBooker.uid, second.bookingId, {
      action: "cancel",
    });
    expect(
      (await getAdminDb()
        .collection("bookings")
        .doc(second.bookingId)
        .get()).data()?.status,
    ).toBe("cancelled");

    const rebooked = await createBooking(secondBooker.uid, {
      ...input,
      providerId: otherProvider.uid,
      email: "second@example.com",
      phone: "+1 (416) 555-0199",
    });
    expect(rebooked.bookingId).toBeTruthy();
  });
});

describe("booking view flags and arrival options", () => {
  beforeEach(async () => {
    await resetEmulator();
  });

  it("computes provider arrival options and role-specific actions at a fixed time", async () => {
    const provider = await signUpTestUser("Maya Provider");
    const booker = await signUpTestUser("Alex Booker");
    await seedBookingRecord({
      id: "flags-booking",
      providerId: provider.uid,
      bookerId: booker.uid,
      date: "2026-12-28",
    });
    const now = DateTime.fromISO("2026-12-24T09:00", {
      zone: TORONTO,
    }).toJSDate();

    const providerView = (
      await listBookings(provider.uid, "provider", now)
    )[0];
    expect(providerView).toMatchObject({
      id: "flags-booking",
      arrivalOptions: ["09:00", "09:30", "10:00", "10:30", "11:00", "11:30"],
      canConfirm: true,
      canDecline: true,
      canCancel: false,
      canReview: false,
      reviewed: false,
      expired: false,
    });

    const bookerView = (await listBookings(booker.uid, "booker", now))[0];
    expect(bookerView).toMatchObject({
      arrivalOptions: [],
      canConfirm: false,
      canDecline: false,
      canCancel: true,
      canReview: false,
      reviewed: false,
      expired: false,
    });

    const afterEnd = DateTime.fromISO("2026-12-28T12:00", {
      zone: TORONTO,
    }).toJSDate();
    const expiredView = (
      await listBookings(provider.uid, "provider", afterEnd)
    )[0];
    expect(expiredView).toMatchObject({
      expired: true,
      arrivalOptions: [],
      canConfirm: false,
      canDecline: false,
      canCancel: false,
      canReview: false,
    });
  });
});
