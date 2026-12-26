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

describe("booking reschedule and confirmed cancellation", () => {
  beforeEach(async () => {
    await resetEmulator();
  });

  it("reschedules a pending booking, moves both locks, and increments noticeSeq", async () => {
    const provider = await signUpTestUser("Maya Provider");
    const booker = await signUpTestUser("Alex Booker");
    await seedProviderRecord(provider.uid);
    const date = nextWeekday();
    const targetDate = datePlus(date, 1);
    const id = await seedBookingRecord({
      providerId: provider.uid,
      bookerId: booker.uid,
      date,
      period: "morning",
    });
    const db = getAdminDb();

    const response = await patch(booker, id, {
      action: "reschedule",
      date: targetDate,
      period: "afternoon",
    });
    expect(response.status).toBe(200);
    expect(
      (await db.collection("bookings").doc(id).get()).data(),
    ).toMatchObject({
      date: targetDate,
      period: "afternoon",
      status: "pending",
      noticeSeq: 1,
      availabilitySnapshot: {
        enabled: true,
        start: "09:00",
        end: "17:00",
      },
    });
    expect((await db.collection("slotLocks").doc(slotLockId(provider.uid, date, "morning")).get()).exists).toBe(false);
    expect((await db.collection("bookerLocks").doc(bookerLockId(booker.uid, date, "morning")).get()).exists).toBe(false);
    expect(
      (await db.collection("slotLocks").doc(slotLockId(provider.uid, targetDate, "afternoon")).get()).data()?.bookingId,
    ).toBe(id);
    expect(
      (await db.collection("bookerLocks").doc(bookerLockId(booker.uid, targetDate, "afternoon")).get()).data()?.bookingId,
    ).toBe(id);

    const secondTarget = datePlus(targetDate, 1);
    const second = await patch(booker, id, {
      action: "reschedule",
      date: secondTarget,
      period: "morning",
    });
    expect(second.status).toBe(200);
    expect(
      (await db.collection("bookings").doc(id).get()).data()?.noticeSeq,
    ).toBe(2);
  });

  it("resets a confirmed booking to pending and clears arrival, then a second confirm uses a new noticeSeq", async () => {
    const provider = await signUpTestUser("Maya Provider");
    const booker = await signUpTestUser("Alex Booker");
    await seedProviderRecord(provider.uid);
    const date = nextWeekday();
    const targetDate = datePlus(date, 1);
    const id = await seedBookingRecord({
      providerId: provider.uid,
      bookerId: booker.uid,
      date,
      period: "morning",
      status: "confirmed",
      arrivalTime: "10:00",
    });
    await getAdminDb().collection("bookings").doc(id).update({
      confirmedAt: new Date("2026-12-01T12:00:00Z"),
    });

    const response = await patch(booker, id, {
      action: "reschedule",
      date: targetDate,
      period: "afternoon",
    });
    expect(response.status).toBe(200);
    const db = getAdminDb();
    expect((await db.collection("bookings").doc(id).get()).data()).toMatchObject({
      date: targetDate,
      period: "afternoon",
      status: "pending",
      arrivalTime: null,
      confirmedAt: null,
      noticeSeq: 1,
    });
    expect(
      (await db.collection("slotLocks").doc(slotLockId(provider.uid, date, "morning")).get()).exists,
    ).toBe(false);
    expect(
      (await db.collection("slotLocks").doc(slotLockId(provider.uid, targetDate, "afternoon")).get()).exists,
    ).toBe(true);

    const confirmed = await patch(provider, id, {
      action: "confirm",
      arrivalTime: "14:30",
    });
    expect(confirmed.status).toBe(200);
    expect((await db.collection("bookings").doc(id).get()).data()).toMatchObject({
      status: "confirmed",
      arrivalTime: "14:30",
      noticeSeq: 2,
    });
  });

  it("rejects same-slot, unauthorized, malformed, past, and already-started reschedules without changing the original booking", async () => {
    const provider = await signUpTestUser("Maya Provider");
    const booker = await signUpTestUser("Alex Booker");
    const stranger = await signUpTestUser("Other Booker");
    await seedProviderRecord(provider.uid);
    const date = nextWeekday();
    const targetDate = datePlus(date, 1);
    const id = await seedBookingRecord({
      providerId: provider.uid,
      bookerId: booker.uid,
      date,
      period: "morning",
      status: "confirmed",
      arrivalTime: "10:00",
    });
    const db = getAdminDb();

    const forbidden = await patch(stranger, id, {
      action: "reschedule",
      date: targetDate,
      period: "afternoon",
    });
    expect(forbidden.status).toBe(403);
    const providerForbidden = await patch(provider, id, {
      action: "reschedule",
      date: targetDate,
      period: "afternoon",
    });
    expect(providerForbidden.status).toBe(403);
    const sameSlot = await patch(booker, id, {
      action: "reschedule",
      date,
      period: "morning",
    });
    expect(sameSlot.status).toBe(400);
    expect(await sameSlot.json()).toMatchObject({
      error: { code: "SAME_SLOT" },
    });
    const malformed = await patch(booker, id, {
      action: "reschedule",
      date: "2026-02-31",
      period: "evening",
    });
    expect(malformed.status).toBe(400);
    expect(await malformed.json()).toMatchObject({
      error: { code: "INVALID_INPUT" },
    });
    const past = await patch(booker, id, {
      action: "reschedule",
      date: "2020-01-01",
      period: "afternoon",
    });
    expect(past.status).toBe(400);
    expect(await past.json()).toMatchObject({
      error: { code: "DATE_IN_PAST", field: "date" },
    });
    expect((await db.collection("bookings").doc(id).get()).data()).toMatchObject({
      date,
      period: "morning",
      status: "confirmed",
      arrivalTime: "10:00",
    });
    expect(
      (await db.collection("slotLocks").doc(slotLockId(provider.uid, date, "morning")).get()).exists,
    ).toBe(true);

    await expect(
      transitionBooking(
        booker.uid,
        id,
        { action: "reschedule", date: targetDate, period: "afternoon" },
        DateTime.fromISO(`${date}T14:00`, { zone: TORONTO }).toJSDate(),
      ),
    ).rejects.toMatchObject({ code: "RESCHEDULE_TOO_LATE" });
  });

  it("reschedules an expired pending booking to a future slot and removes its stale locks", async () => {
    const provider = await signUpTestUser("Maya Provider");
    const booker = await signUpTestUser("Alex Booker");
    await seedProviderRecord(provider.uid);
    const expiredDate = DateTime.now()
      .setZone(TORONTO)
      .minus({ days: 2 })
      .toISODate()!;
    const targetDate = datePlus(nextWeekday(), 4);
    const expiredId = await seedBookingRecord({
      providerId: provider.uid,
      bookerId: booker.uid,
      date: expiredDate,
      period: "morning",
      status: "pending",
    });
    const db = getAdminDb();

    const expiredView = (
      await listBookings(booker.uid, "booker", new Date())
    ).find((view) => view.id === expiredId);
    expect(expiredView).toMatchObject({
      expired: true,
      canCancel: false,
      canReschedule: true,
    });
    expect(
      (await db.collection("slotLocks").doc(slotLockId(provider.uid, expiredDate, "morning")).get()).exists,
    ).toBe(true);

    const response = await patch(booker, expiredId, {
      action: "reschedule",
      date: targetDate,
      period: "afternoon",
    });
    expect(response.status).toBe(200);
    expect(
      (await db.collection("bookings").doc(expiredId).get()).data(),
    ).toMatchObject({
      date: targetDate,
      period: "afternoon",
      status: "pending",
      noticeSeq: 1,
    });
    expect(
      (await db.collection("slotLocks").doc(slotLockId(provider.uid, expiredDate, "morning")).get()).exists,
    ).toBe(false);
    expect(
      (await db.collection("bookerLocks").doc(bookerLockId(booker.uid, expiredDate, "morning")).get()).exists,
    ).toBe(false);
    expect(
      (await db.collection("slotLocks").doc(slotLockId(provider.uid, targetDate, "afternoon")).get()).data()?.bookingId,
    ).toBe(expiredId);
    expect(
      (await db.collection("bookerLocks").doc(bookerLockId(booker.uid, targetDate, "afternoon")).get()).data()?.bookingId,
    ).toBe(expiredId);
  });

  it("rejects target slot and booker-lock conflicts without releasing the original locks", async () => {
    const provider = await signUpTestUser("Maya Provider");
    const otherProvider = await signUpTestUser("Other Provider");
    const booker = await signUpTestUser("Alex Booker");
    const secondBooker = await signUpTestUser("Second Booker");
    await seedProviderRecord(provider.uid);
    await seedProviderRecord(otherProvider.uid);
    const date = nextWeekday();
    const targetDate = datePlus(date, 1);
    const id = await seedBookingRecord({
      providerId: provider.uid,
      bookerId: booker.uid,
      date,
      period: "morning",
    });
    const otherId = await seedBookingRecord({
      providerId: provider.uid,
      bookerId: secondBooker.uid,
      date: targetDate,
      period: "afternoon",
    });
    const db = getAdminDb();

    const slotTaken = await patch(booker, id, {
      action: "reschedule",
      date: targetDate,
      period: "afternoon",
    });
    expect(slotTaken.status).toBe(409);
    expect(await slotTaken.json()).toMatchObject({
      error: { code: "SLOT_TAKEN" },
    });
    expect((await db.collection("bookings").doc(id).get()).data()).toMatchObject({
      date,
      period: "morning",
      status: "pending",
    });
    expect((await db.collection("slotLocks").doc(slotLockId(provider.uid, date, "morning")).get()).exists).toBe(true);
    expect(
      (await db.collection("slotLocks").doc(slotLockId(provider.uid, targetDate, "afternoon")).get()).data()?.bookingId,
    ).toBe(otherId);

    const thirdDate = datePlus(targetDate, 1);
    const otherBooking = await seedBookingRecord({
      providerId: otherProvider.uid,
      bookerId: booker.uid,
      date: thirdDate,
      period: "morning",
    });
    const bookerBusy = await patch(booker, id, {
      action: "reschedule",
      date: thirdDate,
      period: "morning",
    });
    expect(bookerBusy.status).toBe(409);
    expect(await bookerBusy.json()).toMatchObject({
      error: { code: "BOOKER_BUSY" },
    });
    expect((await db.collection("bookings").doc(id).get()).data()).toMatchObject({
      date,
      period: "morning",
      status: "pending",
    });
    expect(
      (await db.collection("slotLocks").doc(slotLockId(provider.uid, date, "morning")).get()).data()?.bookingId,
    ).toBe(id);
    expect(
      (await db.collection("bookerLocks").doc(bookerLockId(booker.uid, thirdDate, "morning")).get()).data()?.bookingId,
    ).toBe(otherBooking);
  });

  it("cancels a confirmed booking, clears arrival, releases both locks, and records noticeSeq", async () => {
    const provider = await signUpTestUser("Maya Provider");
    const booker = await signUpTestUser("Alex Booker");
    await seedProviderRecord(provider.uid);
    const date = nextWeekday();
    const id = await seedBookingRecord({
      providerId: provider.uid,
      bookerId: booker.uid,
      date,
      period: "morning",
      status: "confirmed",
      arrivalTime: "10:00",
    });
    const db = getAdminDb();
    const response = await patch(booker, id, { action: "cancel" });
    expect(response.status).toBe(200);
    expect((await db.collection("bookings").doc(id).get()).data()).toMatchObject({
      status: "cancelled",
      arrivalTime: null,
      noticeSeq: 1,
    });
    expect((await db.collection("bookings").doc(id).get()).data()?.cancelledAt).toBeTruthy();
    expect(
      (await db.collection("slotLocks").doc(slotLockId(provider.uid, date, "morning")).get()).exists,
    ).toBe(false);
    expect(
      (await db.collection("bookerLocks").doc(bookerLockId(booker.uid, date, "morning")).get()).exists,
    ).toBe(false);
    const again = await patch(booker, id, { action: "cancel" });
    expect(again.status).toBe(409);
    expect(await again.json()).toMatchObject({
      error: { code: "INVALID_TRANSITION" },
    });
  });

  it("shows the provider contact only to the booker of a confirmed booking", async () => {
    const provider = await signUpTestUser("Maya Provider");
    const booker = await signUpTestUser("Alex Booker");
    await seedProviderRecord(provider.uid, {
      displayName: "Maya Contact",
      contactEmail: "maya.contact@example.com",
      contactPhone: "+1 (416) 555-0177",
    });
    const date = nextWeekday();
    const id = await seedBookingRecord({
      providerId: provider.uid,
      bookerId: booker.uid,
      date,
    });

    const pendingView = (
      await listBookings(booker.uid, "booker")
    ).find((view) => view.id === id);
    expect(pendingView?.providerContact).toBeNull();

    await transitionBooking(provider.uid, id, {
      action: "confirm",
      arrivalTime: "10:00",
    });
    const confirmedBookerView = (
      await listBookings(booker.uid, "booker")
    ).find((view) => view.id === id);
    expect(confirmedBookerView?.providerContact).toEqual({
      name: "Maya Contact",
      email: "maya.contact@example.com",
      phone: "+1 (416) 555-0177",
    });
    const providerView = (
      await listBookings(provider.uid, "provider")
    ).find((view) => view.id === id);
    expect(providerView?.providerContact).toBeNull();

    await transitionBooking(booker.uid, id, { action: "cancel" });
    const cancelledBookerView = (
      await listBookings(booker.uid, "booker")
    ).find((view) => view.id === id);
    expect(cancelledBookerView?.providerContact).toBeNull();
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
      canReschedule: false,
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
      canReschedule: true,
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
      canReschedule: false,
      canReview: false,
    });
    const expiredBookerView = (
      await listBookings(booker.uid, "booker", afterEnd)
    )[0];
    expect(expiredBookerView).toMatchObject({
      expired: true,
      canCancel: false,
      canReschedule: true,
      canReview: false,
    });

    await getAdminDb().collection("bookings").doc("flags-booking").update({
      status: "confirmed",
      arrivalTime: "10:00",
    });
    const confirmedBookerView = (
      await listBookings(booker.uid, "booker", now)
    )[0];
    expect(confirmedBookerView).toMatchObject({
      canCancel: true,
      canReschedule: true,
      canReview: false,
    });
  });
});
