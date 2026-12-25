import { DateTime } from "luxon";
import { beforeEach, describe, expect, it } from "vitest";
import { POST as postReview } from "@/app/api/bookings/[id]/review/route";
import { GET as getImage } from "@/app/api/images/[...path]/route";
import { GET as getReviewPhoto } from "@/app/api/reviews/[id]/photo/route";
import { getAdminDb, getAdminStorage } from "@/lib/server/firebase-admin";
import { listBookings } from "@/lib/server/bookings";
import { getProviderDetail } from "@/lib/server/providers";
import { readImage, saveImage } from "@/lib/server/storage";
import { tinyPngBytes, tinyPngFile } from "../fixtures/tiny-png";
import type { TestUser } from "./helpers";
import { resetEmulator, signUpTestUser } from "./helpers";
import {
  TORONTO,
  isoYesterday,
  seedBookingRecord,
  seedProviderRecord,
  seedUserRecord,
} from "./test-data";

async function seedBooker(name = "Alex Booker"): Promise<TestUser> {
  const booker = await signUpTestUser(name);
  await seedUserRecord(booker.uid, name);
  return booker;
}

function submitReview(
  tester: TestUser,
  bookingId: string,
  input: { rating?: string | number; comment?: string; photos?: File[] },
): Promise<Response> {
  const form = new FormData();
  if (input.rating !== undefined) form.set("rating", String(input.rating));
  if (input.comment !== undefined) form.set("comment", input.comment);
  for (const photo of input.photos ?? []) form.append("photos", photo);
  return postReview(
    new Request(`http://localhost:3000/api/bookings/${bookingId}/review`, {
      method: "POST",
      headers: { authorization: tester.headers.authorization },
      body: form,
    }),
    { params: Promise.resolve({ id: bookingId }) },
  );
}

async function providerRatings(uid: string, serviceId = "svc-main") {
  const snapshot = await getAdminDb().collection("providers").doc(uid).get();
  const service = (
    (snapshot.data()?.services as
      | Array<Record<string, unknown>>
      | undefined) ?? []
  ).find((item) => item.id === serviceId);
  return {
    ratingSum: service?.ratingSum,
    ratingCount: service?.ratingCount,
    ratingAvg: service?.ratingAvg,
  };
}

describe("review submission", () => {
  beforeEach(async () => {
    await resetEmulator();
  });

  it("accepts rating-only, updates aggregates across reviews, and rejects a duplicate", async () => {
    const provider = await signUpTestUser("Maya Provider");
    await seedProviderRecord(provider.uid);
    const firstBooker = await seedBooker("Alex Booker");
    const secondBooker = await seedBooker("Second Booker");
    const firstBooking = await seedBookingRecord({
      providerId: provider.uid,
      bookerId: firstBooker.uid,
      date: isoYesterday(),
      status: "confirmed",
      arrivalTime: "10:00",
      withLocks: false,
    });
    const secondBooking = await seedBookingRecord({
      providerId: provider.uid,
      bookerId: secondBooker.uid,
      date: isoYesterday(),
      status: "confirmed",
      arrivalTime: "10:00",
      withLocks: false,
    });

    const first = await submitReview(firstBooker, firstBooking, { rating: 5 });
    expect(first.status).toBe(201);
    const saved = await getAdminDb()
      .collection("reviews")
      .doc(firstBooking)
      .get();
    expect(saved.data()).toMatchObject({
      bookingId: firstBooking,
      providerId: provider.uid,
      serviceId: "svc-main",
      bookerId: firstBooker.uid,
      rating: 5,
      comment: "",
      photoPaths: [],
      reviewerName: "Alex Booker",
    });
    expect(await providerRatings(provider.uid)).toEqual({
      ratingSum: 5,
      ratingCount: 1,
      ratingAvg: 5,
    });

    const detail = await getProviderDetail(provider.uid);
    expect(detail.provider.services[0]).toMatchObject({
      serviceId: "svc-main",
      ratingAvg: 5,
      ratingCount: 1,
    });
    expect(detail.reviews).toHaveLength(1);
    expect(detail.reviews[0]).toMatchObject({
      serviceId: "svc-main",
      rating: 5,
      comment: "",
      photoUrls: [],
      reviewerName: "Alex Booker",
    });

    const reviewedView = (await listBookings(firstBooker.uid, "booker"))[0];
    expect(reviewedView).toMatchObject({
      reviewed: true,
      canReview: false,
      status: "confirmed",
    });

    const duplicate = await submitReview(firstBooker, firstBooking, {
      rating: 4,
    });
    expect(duplicate.status).toBe(409);
    expect(await duplicate.json()).toEqual({
      error: { code: "REVIEW_EXISTS" },
    });

    const second = await submitReview(secondBooker, secondBooking, {
      rating: 3,
    });
    expect(second.status).toBe(201);
    expect(await providerRatings(provider.uid)).toEqual({
      ratingSum: 8,
      ratingCount: 2,
      ratingAvg: 4,
    });
  });

  it("accepts comment and photos, stores them under reviews/{bookingId}, and serves them only through the gated review route", async () => {
    const provider = await signUpTestUser("Maya Provider");
    await seedProviderRecord(provider.uid);
    const booker = await seedBooker();
    const bookingId = await seedBookingRecord({
      providerId: provider.uid,
      bookerId: booker.uid,
      date: isoYesterday(),
      status: "confirmed",
      withLocks: false,
    });

    const response = await submitReview(booker, bookingId, {
      rating: 4,
      comment: "  Lovely work  ",
      photos: [tinyPngFile("one.png")],
    });
    expect(response.status).toBe(201);
    const review = await getAdminDb()
      .collection("reviews")
      .doc(bookingId)
      .get();
    const data = review.data() as { photoPaths: string[]; comment: string };
    expect(data.comment).toBe("Lovely work");
    expect(data.photoPaths).toHaveLength(1);
    for (const path of data.photoPaths) {
      expect(path).toMatch(
        new RegExp(`^reviews/${bookingId}/[0-9a-f-]+\\.png$`),
      );
      const stored = await readImage(path);
      expect(stored?.contentType).toBe("image/png");
      expect(stored?.bytes.subarray(0, 8)).toEqual(tinyPngBytes().subarray(0, 8));
    }

    const detail = await getProviderDetail(provider.uid);
    expect(detail.reviews[0]).toMatchObject({
      serviceId: "svc-main",
      rating: 4,
      comment: "Lovely work",
      reviewerName: "Alex Booker",
    });
    expect(detail.reviews[0].photoUrls).toHaveLength(1);
    for (let index = 0; index < 1; index += 1) {
      const url = detail.reviews[0].photoUrls[index];
      expect(url).toBe(
        `/api/reviews/${bookingId}/photo?kind=result&index=${index}`,
      );
      const response = await getReviewPhoto(
        new Request(`http://localhost:3000${url}`),
        { params: Promise.resolve({ id: bookingId }) },
      );
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toBe("image/png");
      expect(
        Array.from(
          new Uint8Array(await response.arrayBuffer()).subarray(0, 8),
        ),
      ).toEqual(Array.from(tinyPngBytes().subarray(0, 8)));
    }
    const direct = await getImage(
      new Request(`http://localhost:3000/api/images/${data.photoPaths[0]}`),
      { params: Promise.resolve({ path: data.photoPaths[0].split("/") }) },
    );
    expect(direct.status).toBe(404);
    expect(await providerRatings(provider.uid)).toEqual({
      ratingSum: 4,
      ratingCount: 1,
      ratingAvg: 4,
    });
  });

  it("returns 404 for an uncommitted review and keeps all legacy review photos visible", async () => {
    const provider = await signUpTestUser("Maya Provider");
    await seedProviderRecord(provider.uid);
    const booker = await seedBooker();
    const missing = "not-a-committed-review";
    const absent = await getReviewPhoto(
      new Request(
        `http://localhost:3000/api/reviews/${missing}/photo?kind=result&index=0`,
      ),
      { params: Promise.resolve({ id: missing }) },
    );
    expect(absent.status).toBe(404);
    expect(await absent.json()).toEqual({ error: { code: "NOT_FOUND" } });

    const bookingId = await seedBookingRecord({
      providerId: provider.uid,
      bookerId: booker.uid,
      date: isoYesterday(),
      status: "confirmed",
      withLocks: false,
    });
    const photoPaths = [
      `reviews/${bookingId}/legacy-one.png`,
      `reviews/${bookingId}/legacy-two.png`,
      `reviews/${bookingId}/legacy-three.png`,
    ];
    for (const path of photoPaths) {
      await saveImage(path, tinyPngBytes(), "image/png");
    }
    await getAdminDb()
      .collection("reviews")
      .doc(bookingId)
      .set({
        bookingId,
        providerId: provider.uid,
        serviceId: "svc-main",
        bookerId: booker.uid,
        rating: 5,
        comment: "Legacy multi-photo review",
        photoPaths,
        reviewerName: "Alex Booker",
        createdAt: new Date(),
      });

    const detail = await getProviderDetail(provider.uid);
    expect(detail.reviews[0].photoUrls).toEqual([
      `/api/reviews/${bookingId}/photo?kind=result&index=0`,
      `/api/reviews/${bookingId}/photo?kind=result&index=1`,
      `/api/reviews/${bookingId}/photo?kind=result&index=2`,
    ]);
    for (const url of detail.reviews[0].photoUrls) {
      const response = await getReviewPhoto(
        new Request(`http://localhost:3000${url}`),
        { params: Promise.resolve({ id: bookingId }) },
      );
      expect(response.status).toBe(200);
    }
  });

  it("keeps rating aggregates and review counts isolated per service", async () => {
    const provider = await signUpTestUser("Maya Provider");
    await seedProviderRecord(provider.uid, {
      services: [
        { id: "svc-main" },
        {
          id: "svc-garden",
          category: "gardening",
          serviceTitle: "Garden rescue",
          priceCents: 3500,
        },
      ],
    });
    const cleaningBooker = await seedBooker("Clean Reviewer");
    const gardenBooker = await seedBooker("Garden Reviewer");
    const cleaningBooking = await seedBookingRecord({
      providerId: provider.uid,
      serviceId: "svc-main",
      bookerId: cleaningBooker.uid,
      date: isoYesterday(),
      status: "confirmed",
      withLocks: false,
    });
    const gardenBooking = await seedBookingRecord({
      providerId: provider.uid,
      serviceId: "svc-garden",
      bookerId: gardenBooker.uid,
      date: isoYesterday(),
      status: "confirmed",
      withLocks: false,
    });

    expect(
      (await submitReview(cleaningBooker, cleaningBooking, { rating: 5 }))
        .status,
    ).toBe(201);
    expect(
      (await submitReview(gardenBooker, gardenBooking, { rating: 2 })).status,
    ).toBe(201);
    expect(await providerRatings(provider.uid, "svc-main")).toEqual({
      ratingSum: 5,
      ratingCount: 1,
      ratingAvg: 5,
    });
    expect(await providerRatings(provider.uid, "svc-garden")).toEqual({
      ratingSum: 2,
      ratingCount: 1,
      ratingAvg: 2,
    });

    const detail = await getProviderDetail(provider.uid);
    const byId = Object.fromEntries(
      detail.provider.services.map((service) => [service.serviceId, service]),
    );
    expect(byId["svc-main"]).toMatchObject({
      ratingAvg: 5,
      ratingCount: 1,
    });
    expect(byId["svc-garden"]).toMatchObject({
      ratingAvg: 2,
      ratingCount: 1,
    });

    const reviews = await getAdminDb().collection("reviews").get();
    const serviceByBooking = Object.fromEntries(
      reviews.docs.map((doc) => [doc.id, doc.data().serviceId]),
    );
    expect(serviceByBooking[cleaningBooking]).toBe("svc-main");
    expect(serviceByBooking[gardenBooking]).toBe("svc-garden");
  });

  it("still accepts a review for a removed service without changing the remaining service", async () => {
    const provider = await signUpTestUser("Maya Provider");
    await seedProviderRecord(provider.uid, {
      services: [
        { id: "svc-main" },
        { id: "svc-keep", serviceTitle: "Garden rescue" },
      ],
    });
    const booker = await seedBooker("Removed Service Reviewer");
    const bookingId = await seedBookingRecord({
      providerId: provider.uid,
      serviceId: "svc-main",
      bookerId: booker.uid,
      date: isoYesterday(),
      status: "confirmed",
      withLocks: false,
    });
    const providerRef = getAdminDb().collection("providers").doc(provider.uid);
    const raw = (await providerRef.get()).data() as {
      services: Array<{ id: string }>;
    };
    await providerRef.update({
      services: raw.services.filter((service) => service.id !== "svc-main"),
    });

    const response = await submitReview(booker, bookingId, {
      rating: 4,
      comment: "Still a fair job.",
    });
    expect(response.status).toBe(201);
    const saved = await getAdminDb()
      .collection("reviews")
      .doc(bookingId)
      .get();
    expect(saved.data()).toMatchObject({
      serviceId: "svc-main",
      rating: 4,
      comment: "Still a fair job.",
    });
    expect(await providerRatings(provider.uid, "svc-keep")).toEqual({
      ratingSum: 0,
      ratingCount: 0,
      ratingAvg: 0,
    });
    const detail = await getProviderDetail(provider.uid);
    expect(detail.provider.services.map((service) => service.serviceId)).toEqual(
      ["svc-keep"],
    );
  });

  it("rejects pending, future, wrong-user, and provider self-review attempts", async () => {
    const provider = await signUpTestUser("Maya Provider");
    await seedProviderRecord(provider.uid);
    const booker = await seedBooker();
    const intruder = await signUpTestUser("Intruder");
    const pendingId = await seedBookingRecord({
      providerId: provider.uid,
      bookerId: booker.uid,
      date: isoYesterday(),
      status: "pending",
      withLocks: false,
    });
    const futureId = await seedBookingRecord({
      providerId: provider.uid,
      bookerId: booker.uid,
      date: DateTime.now().setZone(TORONTO).plus({ days: 2 }).toISODate()!,
      status: "confirmed",
      withLocks: false,
    });
    const pastId = await seedBookingRecord({
      providerId: provider.uid,
      bookerId: booker.uid,
      date: isoYesterday(),
      status: "confirmed",
      withLocks: false,
    });

    const pending = await submitReview(booker, pendingId, { rating: 5 });
    expect(pending.status).toBe(409);
    expect(await pending.json()).toEqual({
      error: { code: "REVIEW_NOT_ELIGIBLE" },
    });

    const future = await submitReview(booker, futureId, { rating: 5 });
    expect(future.status).toBe(409);
    expect(await future.json()).toEqual({
      error: { code: "REVIEW_NOT_ELIGIBLE" },
    });

    const intruderAttempt = await submitReview(intruder, pastId, {
      rating: 5,
    });
    expect(intruderAttempt.status).toBe(403);
    expect(await intruderAttempt.json()).toEqual({
      error: { code: "FORBIDDEN" },
    });

    const selfAttempt = await submitReview(provider, pastId, { rating: 5 });
    expect(selfAttempt.status).toBe(403);

    expect(
      (
        await getAdminDb()
          .collection("reviews")
          .where("providerId", "==", provider.uid)
          .get()
      ).size,
    ).toBe(0);
  });

  it("validates rating and photo count before writing anything", async () => {
    const provider = await signUpTestUser("Maya Provider");
    await seedProviderRecord(provider.uid);
    const booker = await seedBooker();
    const bookingId = await seedBookingRecord({
      providerId: provider.uid,
      bookerId: booker.uid,
      date: isoYesterday(),
      status: "confirmed",
      withLocks: false,
    });

    for (const rating of [undefined, "0", "6", "3.5", "five"]) {
      const response = await submitReview(
        booker,
        bookingId,
        rating === undefined ? {} : { rating },
      );
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({
        error: { code: "INVALID_INPUT", field: "rating" },
      });
    }

    const tooMany = await submitReview(booker, bookingId, {
      rating: 5,
      photos: [
        tinyPngFile("1.png"),
        tinyPngFile("2.png"),
      ],
    });
    expect(tooMany.status).toBe(400);
    expect(await tooMany.json()).toEqual({
      error: { code: "INVALID_INPUT", field: "photos" },
    });

    expect(
      (await getAdminDb().collection("reviews").doc(bookingId).get()).exists,
    ).toBe(false);
    expect(await providerRatings(provider.uid)).toEqual({
      ratingSum: 0,
      ratingCount: 0,
      ratingAvg: 0,
    });
  });

  it("handles a parallel duplicate review with one winner and no orphan review photo", async () => {
    const provider = await signUpTestUser("Maya Provider");
    await seedProviderRecord(provider.uid);
    const booker = await seedBooker();
    const bookingId = await seedBookingRecord({
      providerId: provider.uid,
      bookerId: booker.uid,
      date: isoYesterday(),
      status: "confirmed",
      withLocks: false,
    });

    const responses = await Promise.all([
      submitReview(booker, bookingId, {
        rating: 5,
        photos: [tinyPngFile("first.png")],
      }),
      submitReview(booker, bookingId, {
        rating: 4,
        photos: [tinyPngFile("second.png")],
      }),
    ]);
    expect(responses.map((response) => response.status).sort()).toEqual([
      201, 409,
    ]);
    const loser = responses.find((response) => response.status === 409)!;
    expect(await loser.json()).toEqual({
      error: { code: "REVIEW_EXISTS" },
    });
    const saved = await getAdminDb()
      .collection("reviews")
      .doc(bookingId)
      .get();
    const rating = saved.data()?.rating as number;
    expect(await providerRatings(provider.uid)).toEqual({
      ratingSum: rating,
      ratingCount: 1,
      ratingAvg: rating,
    });

    const [files] = await getAdminStorage()
      .bucket()
      .getFiles({ prefix: `reviews/${bookingId}/` });
    expect(files).toHaveLength(1);
  });

  it("serves a review photo for a booking whose ID uses real Firestore auto-ID characters", async () => {
    const provider = await signUpTestUser("Maya Provider");
    await seedProviderRecord(provider.uid);
    const booker = await seedBooker();
    // Firestore auto IDs are base62, unlike the UUIDs used by older seed helpers.
    const bookingId = "PGT7HjIbjzhG8GhuwIO0";
    await seedBookingRecord({
      id: bookingId,
      providerId: provider.uid,
      bookerId: booker.uid,
      date: isoYesterday(),
      status: "confirmed",
      withLocks: false,
    });

    const response = await submitReview(booker, bookingId, {
      rating: 5,
      photos: [tinyPngFile("review.png")],
    });
    expect(response.status).toBe(201);
    const review = await getAdminDb()
      .collection("reviews")
      .doc(bookingId)
      .get();
    const photoPath = (review.data() as { photoPaths: string[] })
      .photoPaths[0];
    expect(photoPath).toMatch(
      new RegExp(`^reviews/${bookingId}/[0-9a-f-]+\\.png$`),
    );

    const detail = await getProviderDetail(provider.uid);
    const gatedUrl = detail.reviews[0].photoUrls[0];
    expect(gatedUrl).toBe(
      `/api/reviews/${bookingId}/photo?kind=result&index=0`,
    );
    const image = await getReviewPhoto(
      new Request(`http://localhost:3000${gatedUrl}`),
      { params: Promise.resolve({ id: bookingId }) },
    );
    expect(image.status).toBe(200);
    expect(image.headers.get("content-type")).toBe("image/png");
    expect(
      Buffer.from(await image.arrayBuffer()).subarray(0, 8),
    ).toEqual(tinyPngBytes().subarray(0, 8));
  });
});
