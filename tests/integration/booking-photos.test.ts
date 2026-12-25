import { DateTime } from "luxon";
import sharp from "sharp";
import { beforeEach, describe, expect, it } from "vitest";
import { POST as postBookingRoute } from "@/app/api/bookings/route";
import { GET as getBookingPhoto } from "@/app/api/bookings/[id]/photo/route";
import { getAdminDb, getAdminStorage } from "@/lib/server/firebase-admin";
import { listBookings } from "@/lib/server/bookings";
import { readImage } from "@/lib/server/storage";
import { detectImageType } from "@/lib/domain/image";
import { noisyJpeg } from "../fixtures/noisy-jpeg";
import { tinyPngFile } from "../fixtures/tiny-png";
import { resetEmulator, signUpTestUser, type TestUser } from "./helpers";
import { seedProviderRecord } from "./test-data";

const TZ = "America/Toronto";

function nextWeekday(): string {
  let date = DateTime.now().setZone(TZ).plus({ days: 1 });
  while (date.weekday > 5) date = date.plus({ days: 1 });
  return date.toISODate()!;
}

function bookingFields(
  providerId: string,
  date: string,
): Record<string, string> {
  return {
    providerId,
    serviceId: "svc-main",
    date,
    period: "morning",
    bookerName: "Alex Chen",
    email: "alex@example.com",
    phone: "+1 (416) 555-0100",
    address: "123 King St W, Toronto, ON",
    doorNumber: "Unit 7",
    note: "Call when you arrive.",
  };
}

function postJson(
  tester: TestUser,
  fields: Record<string, string>,
): Promise<Response> {
  return postBookingRoute(
    new Request("http://localhost:3000/api/bookings", {
      method: "POST",
      headers: tester.headers,
      body: JSON.stringify(fields),
    }),
  );
}

function postMultipart(
  tester: TestUser,
  fields: Record<string, string>,
  photos: File[] = [],
): Promise<Response> {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  for (const photo of photos) form.append("photo", photo);
  return postBookingRoute(
    new Request("http://localhost:3000/api/bookings", {
      method: "POST",
      headers: { authorization: tester.headers.authorization },
      body: form,
    }),
  );
}

function getPhoto(
  tester: TestUser | null,
  bookingId: string,
): Promise<Response> {
  return getBookingPhoto(
    new Request(
      `http://localhost:3000/api/bookings/${bookingId}/photo`,
      tester ? { headers: tester.headers } : undefined,
    ),
    { params: Promise.resolve({ id: bookingId }) },
  );
}

async function bookingPhotoFiles(): Promise<string[]> {
  const [files] = await getAdminStorage()
    .bucket()
    .getFiles({ prefix: "bookings/" });
  return files.map((file) => file.name).sort();
}

async function clearBookingPhotos(): Promise<void> {
  const [files] = await getAdminStorage()
    .bucket()
    .getFiles({ prefix: "bookings/" });
  await Promise.all(
    files.map((file) =>
      file.delete().catch(() => {
        // A concurrent cleanup may already have removed the object.
      }),
    ),
  );
}

describe("booking work-object photos", () => {
  beforeEach(async () => {
    await resetEmulator();
    await clearBookingPhotos();
  });

  it("creates a booking with a private photo readable only by its booker and provider", async () => {
    const provider = await signUpTestUser("Maya Provider");
    const booker = await signUpTestUser("Alex Chen");
    const other = await signUpTestUser("Jordan Lee");
    await seedProviderRecord(provider.uid);
    const date = nextWeekday();

    const response = await postMultipart(
      booker,
      bookingFields(provider.uid, date),
      [tinyPngFile("roof-before.png")],
    );
    expect(response.status).toBe(201);
    const { bookingId } = (await response.json()) as { bookingId: string };
    const booking = await getAdminDb()
      .collection("bookings")
      .doc(bookingId)
      .get();
    const data = booking.data() as {
      photoPath: string;
      photoContentType: string;
    };
    expect(data.photoPath).toMatch(
      new RegExp(`^bookings/${bookingId}/[0-9a-f-]+\\.webp$`),
    );
    expect(data.photoContentType).toBe("image/webp");
    const stored = await readImage(data.photoPath);
    expect(stored?.contentType).toBe("image/webp");
    expect(detectImageType(stored!.bytes)).toBe("image/webp");

    const bookerView = (await listBookings(booker.uid, "booker"))[0];
    expect(bookerView.hasPhoto).toBe(true);
    const providerView = (await listBookings(provider.uid, "provider"))[0];
    expect(providerView.hasPhoto).toBe(true);

    for (const tester of [booker, provider]) {
      const photo = await getPhoto(tester, bookingId);
      expect(photo.status).toBe(200);
      expect(photo.headers.get("content-type")).toBe("image/webp");
      expect(photo.headers.get("cache-control")).toBe("private, no-store");
      expect(
        detectImageType(new Uint8Array(await photo.arrayBuffer())),
      ).toBe("image/webp");
    }
    const privateRead = await getPhoto(other, bookingId);
    expect(privateRead.status).toBe(404);
    expect(await privateRead.json()).toEqual({
      error: { code: "NOT_FOUND" },
    });
    const anonymousRead = await getPhoto(null, bookingId);
    expect(anonymousRead.status).toBe(401);
    expect(await anonymousRead.json()).toEqual({
      error: { code: "UNAUTHENTICATED" },
    });
  });

  it("keeps JSON bookings working without a photo and returns 404 from the photo endpoint", async () => {
    const provider = await signUpTestUser("Maya Provider");
    const booker = await signUpTestUser("Alex Chen");
    await seedProviderRecord(provider.uid);
    const response = await postJson(
      booker,
      bookingFields(provider.uid, nextWeekday()),
    );
    expect(response.status).toBe(201);
    const { bookingId } = (await response.json()) as { bookingId: string };
    const booking = await getAdminDb()
      .collection("bookings")
      .doc(bookingId)
      .get();
    expect(booking.data()).not.toHaveProperty("photoPath");
    expect((await listBookings(booker.uid, "booker"))[0].hasPhoto).toBe(false);
    const photo = await getPhoto(booker, bookingId);
    expect(photo.status).toBe(404);
    expect(await photo.json()).toEqual({ error: { code: "NOT_FOUND" } });
    expect(await bookingPhotoFiles()).toEqual([]);
  });

  it("rejects a corrupt photo before writing a booking or any stored object", async () => {
    const provider = await signUpTestUser("Maya Provider");
    const booker = await signUpTestUser("Alex Chen");
    await seedProviderRecord(provider.uid);
    const bad = new File(["not a real image"], "bad.png", {
      type: "image/png",
    });
    const response = await postMultipart(
      booker,
      bookingFields(provider.uid, nextWeekday()),
      [bad],
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: { code: "INVALID_IMAGE", field: "photo" },
    });
    const bookings = await getAdminDb().collection("bookings").get();
    expect(bookings.empty).toBe(true);
    expect(await bookingPhotoFiles()).toEqual([]);
  });

  it("rejects an oversized photo and multiple photos without side effects", async () => {
    const provider = await signUpTestUser("Maya Provider");
    const booker = await signUpTestUser("Alex Chen");
    await seedProviderRecord(provider.uid);
    const fields = bookingFields(provider.uid, nextWeekday());
    const tooLargeBytes = new Uint8Array(5 * 1024 * 1024 + 1);
    const tooLarge = new File([tooLargeBytes], "too-large.png", {
      type: "image/png",
    });
    const oversized = await postMultipart(booker, fields, [tooLarge]);
    expect(oversized.status).toBe(400);
    expect(await oversized.json()).toEqual({
      error: { code: "IMAGE_TOO_LARGE", field: "photo" },
    });

    const multiple = await postMultipart(booker, fields, [
      tinyPngFile("one.png"),
      tinyPngFile("two.png"),
    ]);
    expect(multiple.status).toBe(400);
    expect(await multiple.json()).toEqual({
      error: { code: "INVALID_INPUT", field: "photo" },
    });
    expect((await getAdminDb().collection("bookings").get()).empty).toBe(true);
    expect(await bookingPhotoFiles()).toEqual([]);
  });

  it("deletes the staged photo when the booking transaction loses the slot", async () => {
    const provider = await signUpTestUser("Maya Provider");
    const first = await signUpTestUser("Alex Chen");
    const second = await signUpTestUser("Jordan Lee");
    await seedProviderRecord(provider.uid);
    const fields = bookingFields(provider.uid, nextWeekday());
    const occupied = await postJson(first, fields);
    expect(occupied.status).toBe(201);
    expect(await bookingPhotoFiles()).toEqual([]);

    const conflict = await postMultipart(second, fields, [
      tinyPngFile("roof-before.png"),
    ]);
    expect(conflict.status).toBe(409);
    expect(await conflict.json()).toEqual({
      error: { code: "SLOT_TAKEN" },
    });
    const bookings = await getAdminDb().collection("bookings").get();
    expect(bookings.size).toBe(1);
    expect(await bookingPhotoFiles()).toEqual([]);
  });

  it("compresses a noisy large booking photo to a WebP within 1 MiB before storage", async () => {
    const provider = await signUpTestUser("Maya Provider");
    const booker = await signUpTestUser("Alex Chen");
    await seedProviderRecord(provider.uid);
    const input = await noisyJpeg();
    expect(input.length).toBeGreaterThan(1024 * 1024);
    expect(input.length).toBeLessThanOrEqual(5 * 1024 * 1024);
    const response = await postMultipart(
      booker,
      bookingFields(provider.uid, nextWeekday()),
      [new File([new Uint8Array(input)], "large-roof.jpg", { type: "image/jpeg" })],
    );
    expect(response.status).toBe(201);
    const { bookingId } = (await response.json()) as { bookingId: string };
    const data = (
      await getAdminDb().collection("bookings").doc(bookingId).get()
    ).data() as { photoPath: string; photoContentType: string };
    expect(data.photoPath).toMatch(
      new RegExp(`^bookings/${bookingId}/[0-9a-f-]+\\.webp$`),
    );
    expect(data.photoContentType).toBe("image/webp");
    const stored = await readImage(data.photoPath);
    expect(stored?.contentType).toBe("image/webp");
    expect(stored!.bytes.length).toBeLessThanOrEqual(1024 * 1024);
    const metadata = await sharp(stored!.bytes).metadata();
    expect(metadata.format).toBe("webp");
  });
});
