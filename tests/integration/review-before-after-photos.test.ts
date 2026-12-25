import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { beforeEach, describe, expect, it } from "vitest";
import { POST as postReview } from "@/app/api/bookings/[id]/review/route";
import { GET as getReviewPhoto } from "@/app/api/reviews/[id]/photo/route";
import { GET as getImage } from "@/app/api/images/[...path]/route";
import { getAdminDb, getAdminStorage } from "@/lib/server/firebase-admin";
import { getProviderDetail } from "@/lib/server/providers";
import { readImage, saveImage } from "@/lib/server/storage";
import { tinyPngFile } from "../fixtures/tiny-png";
import type { TestUser } from "./helpers";
import {
  resetEmulator,
  signUpTestUser,
} from "./helpers";
import {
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

async function exifJpeg(description: string): Promise<Buffer> {
  return sharp({
    create: {
      width: 48,
      height: 32,
      channels: 3,
      background: { r: 180, g: 95, b: 40 },
    },
  })
    .jpeg()
    .withMetadata({
      exif: { IFD0: { ImageDescription: description } },
    })
    .toBuffer();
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

function reviewPhoto(
  bookingId: string,
  kind: "before" | "result",
  index = 0,
): Promise<Response> {
  return getReviewPhoto(
    new Request(
      `http://localhost:3000/api/reviews/${bookingId}/photo?kind=${kind}&index=${index}`,
    ),
    { params: Promise.resolve({ id: bookingId }) },
  );
}

async function reviewFiles(bookingId: string): Promise<string[]> {
  const [files] = await getAdminStorage()
    .bucket()
    .getFiles({ prefix: `reviews/${bookingId}/` });
  return files.map((file) => file.name).sort();
}

async function seedPrivateBeforePhoto(
  bookingId: string,
): Promise<{ photoPath: string; bytes: Buffer }> {
  const bytes = await exifJpeg("secret GPS description before");
  const photoPath = `bookings/${bookingId}/${randomUUID()}.jpg`;
  await saveImage(photoPath, bytes, "image/jpeg");
  return { photoPath, bytes };
}

describe("review before and result photo publication", () => {
  beforeEach(async () => {
    await resetEmulator();
  });

  it("publishes a sanitized before copy only when a review with a result photo is committed", async () => {
    const provider = await signUpTestUser("Maya Provider");
    const booker = await seedBooker();
    await seedProviderRecord(provider.uid);
    const bookingId = randomUUID();
    const before = await seedPrivateBeforePhoto(bookingId);
    await seedBookingRecord({
      id: bookingId,
      providerId: provider.uid,
      bookerId: booker.uid,
      date: isoYesterday(),
      status: "confirmed",
      withLocks: false,
      photoPath: before.photoPath,
      photoContentType: "image/jpeg",
    });

    for (const kind of ["before", "result"] as const) {
      const absent = await reviewPhoto(bookingId, kind);
      expect(absent.status).toBe(404);
    }
    expect((await getProviderDetail(provider.uid)).reviews).toEqual([]);
    const directPrivate = await getImage(
      new Request(`http://localhost:3000/api/images/${before.photoPath}`),
      { params: Promise.resolve({ path: before.photoPath.split("/") }) },
    );
    expect(directPrivate.status).toBe(404);

    const resultBytes = await exifJpeg("secret GPS description after");
    expect((await sharp(resultBytes).metadata()).exif).toBeTruthy();
    const response = await submitReview(booker, bookingId, {
      rating: 5,
      comment: "Before and after.",
      photos: [
        new File([new Uint8Array(resultBytes)], "after.jpg", {
          type: "image/jpeg",
        }),
      ],
    });
    expect(response.status).toBe(201);

    const storedReview = (
      await getAdminDb().collection("reviews").doc(bookingId).get()
    ).data() as { photoPaths: string[]; beforePhotoPath?: string };
    expect(storedReview.photoPaths).toHaveLength(1);
    expect(storedReview.beforePhotoPath).toMatch(
      new RegExp(`^reviews/${bookingId}/[0-9a-f-]+\\.webp$`),
    );
    expect(storedReview.beforePhotoPath).not.toBe(before.photoPath);
    expect(storedReview.photoPaths[0]).toMatch(
      new RegExp(`^reviews/${bookingId}/[0-9a-f-]+\\.webp$`),
    );
    for (const path of [storedReview.beforePhotoPath!, storedReview.photoPaths[0]]) {
      const stored = await readImage(path);
      expect(stored?.contentType).toBe("image/webp");
      const metadata = await sharp(stored!.bytes).metadata();
      expect(metadata.format).toBe("webp");
      expect(metadata.exif).toBeUndefined();
    }
    const original = await readImage(before.photoPath);
    expect((await sharp(original!.bytes).metadata()).exif).toBeTruthy();

    const detail = await getProviderDetail(provider.uid);
    const review = detail.reviews[0];
    expect(review.beforePhotoUrl).toBe(
      `/api/reviews/${bookingId}/photo?kind=before`,
    );
    expect(review.photoUrls).toEqual([
      `/api/reviews/${bookingId}/photo?kind=result&index=0`,
    ]);
    expect(JSON.stringify(detail)).not.toContain(before.photoPath);
    expect(JSON.stringify(detail)).not.toContain("secret GPS");

    for (const [kind, url] of [
      ["before", review.beforePhotoUrl!],
      ["result", review.photoUrls[0]],
    ] as const) {
      const published = await getReviewPhoto(
        new Request(`http://localhost:3000${url}`),
        { params: Promise.resolve({ id: bookingId }) },
      );
      expect(published.status).toBe(200);
      expect(published.headers.get("content-type")).toBe("image/webp");
      const bytes = Buffer.from(await published.arrayBuffer());
      const metadata = await sharp(bytes).metadata();
      expect(metadata.format).toBe("webp");
      expect(metadata.exif).toBeUndefined();
      if (kind === "before") expect(bytes.equals(resultBytes)).toBe(false);
    }
    expect(await reviewFiles(bookingId)).toHaveLength(2);

    const badKind = await getReviewPhoto(
      new Request(
        `http://localhost:3000/api/reviews/${bookingId}/photo?kind=other`,
      ),
      { params: Promise.resolve({ id: bookingId }) },
    );
    expect(badKind.status).toBe(400);
    expect(await badKind.json()).toEqual({
      error: { code: "INVALID_INPUT", field: "kind" },
    });
    const badIndex = await reviewPhoto(bookingId, "result", 1);
    expect(badIndex.status).toBe(404);
  });

  it("does not publish the booking photo when the review has no result photo", async () => {
    const provider = await signUpTestUser("Maya Provider");
    const booker = await seedBooker();
    await seedProviderRecord(provider.uid);
    const bookingId = randomUUID();
    const before = await seedPrivateBeforePhoto(bookingId);
    await seedBookingRecord({
      id: bookingId,
      providerId: provider.uid,
      bookerId: booker.uid,
      date: isoYesterday(),
      status: "confirmed",
      withLocks: false,
      photoPath: before.photoPath,
      photoContentType: "image/jpeg",
    });

    const response = await submitReview(booker, bookingId, { rating: 4 });
    expect(response.status).toBe(201);
    const stored = (
      await getAdminDb().collection("reviews").doc(bookingId).get()
    ).data();
    expect(stored).not.toHaveProperty("beforePhotoPath");
    const detail = await getProviderDetail(provider.uid);
    expect(detail.reviews[0]).not.toHaveProperty("beforePhotoUrl");
    expect(detail.reviews[0].photoUrls).toEqual([]);
    for (const kind of ["before", "result"] as const) {
      expect((await reviewPhoto(bookingId, kind)).status).toBe(404);
    }
    expect(await reviewFiles(bookingId)).toEqual([]);
  });

  it("serves a sanitized result photo alone when the booking had no before photo", async () => {
    const provider = await signUpTestUser("Maya Provider");
    const booker = await seedBooker();
    await seedProviderRecord(provider.uid);
    const bookingId = await seedBookingRecord({
      providerId: provider.uid,
      bookerId: booker.uid,
      date: isoYesterday(),
      status: "confirmed",
      withLocks: false,
    });

    const response = await submitReview(booker, bookingId, {
      rating: 5,
      photos: [tinyPngFile("result-only.png")],
    });
    expect(response.status).toBe(201);
    const detail = await getProviderDetail(provider.uid);
    expect(detail.reviews[0]).not.toHaveProperty("beforePhotoUrl");
    expect(detail.reviews[0].photoUrls).toHaveLength(1);
    expect((await reviewPhoto(bookingId, "result")).status).toBe(200);
    expect((await reviewPhoto(bookingId, "before")).status).toBe(404);
  });

  it("rejects an invalid result photo without creating a review or before copy", async () => {
    const provider = await signUpTestUser("Maya Provider");
    const booker = await seedBooker();
    await seedProviderRecord(provider.uid);
    const bookingId = randomUUID();
    const before = await seedPrivateBeforePhoto(bookingId);
    await seedBookingRecord({
      id: bookingId,
      providerId: provider.uid,
      bookerId: booker.uid,
      date: isoYesterday(),
      status: "confirmed",
      withLocks: false,
      photoPath: before.photoPath,
      photoContentType: "image/jpeg",
    });

    const bad = new File(["not an image"], "bad.png", {
      type: "image/png",
    });
    const response = await submitReview(booker, bookingId, {
      rating: 5,
      photos: [bad],
    });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: { code: "INVALID_IMAGE", field: "photos" },
    });
    expect(
      (await getAdminDb().collection("reviews").doc(bookingId).get()).exists,
    ).toBe(false);
    expect(await reviewFiles(bookingId)).toEqual([]);
    expect((await reviewPhoto(bookingId, "before")).status).toBe(404);
  });

  it("leaves only the winning review's before and result images on a duplicate race", async () => {
    const provider = await signUpTestUser("Maya Provider");
    const booker = await seedBooker();
    await seedProviderRecord(provider.uid);
    const bookingId = randomUUID();
    const before = await seedPrivateBeforePhoto(bookingId);
    await seedBookingRecord({
      id: bookingId,
      providerId: provider.uid,
      bookerId: booker.uid,
      date: isoYesterday(),
      status: "confirmed",
      withLocks: false,
      photoPath: before.photoPath,
      photoContentType: "image/jpeg",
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
    const stored = (
      await getAdminDb().collection("reviews").doc(bookingId).get()
    ).data() as { photoPaths: string[]; beforePhotoPath?: string };
    expect(stored.beforePhotoPath).toBeTruthy();
    expect(stored.photoPaths).toHaveLength(1);
    expect(await reviewFiles(bookingId)).toEqual(
      [stored.beforePhotoPath!, stored.photoPaths[0]].sort(),
    );
  });
});
