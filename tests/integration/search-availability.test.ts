import { DateTime } from "luxon";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as searchRoute } from "@/app/api/search/route";
import { GET as availabilityRoute } from "@/app/api/providers/[id]/availability/route";
import { getAdminDb } from "@/lib/server/firebase-admin";
import { getProviderMonth } from "@/lib/server/availability-service";
import { slotLockId } from "@/lib/server/ids";
import type { ProviderRecord } from "@/lib/server/providers";
import type { Availability } from "@/lib/domain/types";
import { resetEmulator } from "./helpers";

const TZ = "America/Toronto";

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
      lat: 43.6448,
      lng: -79.3962,
    },
    locationPrecision: "APPROXIMATE",
    serviceRadiusKm: 20,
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

async function seedSearchProviders(): Promise<void> {
  await seedProvider("near", {
    serviceTitle: "Home cleaning",
    category: "cleaning",
    serviceLocation: {
      input: "123 King St W, Toronto, ON",
      formattedAddress: "123 King St W, Toronto, ON, Canada",
      lat: 43.6548,
      lng: -79.3962,
    },
    serviceRadiusKm: 5,
    ratingSum: 12,
    ratingCount: 3,
    ratingAvg: 4,
  });
  await seedProvider("too-far-for-provider", {
    serviceTitle: "Garden rescue",
    category: "gardening",
    serviceLocation: {
      input: "123 King St W, Toronto, ON",
      formattedAddress: "123 King St W, Toronto, ON, Canada",
      lat: 43.6848,
      lng: -79.3962,
    },
    serviceRadiusKm: 2,
  });
  await seedProvider("far-high", {
    serviceTitle: "Two-wheel check",
    description: "Chain and brake tuning for city bikes.",
    category: "other",
    customCategory: "Bike tuning",
    serviceLocation: {
      input: "123 King St W, Toronto, ON",
      formattedAddress: "123 King St W, Toronto, ON, Canada",
      lat: 43.7248,
      lng: -79.3962,
    },
    serviceRadiusKm: 20,
    ratingSum: 9.8,
    ratingCount: 2,
    ratingAvg: 4.9,
  });
  await seedProvider("far-low", {
    serviceTitle: "Dog walks",
    category: "pet-care",
    serviceLocation: {
      input: "123 King St W, Toronto, ON",
      formattedAddress: "123 King St W, Toronto, ON, Canada",
      lat: 43.7248,
      lng: -79.3962,
    },
    serviceRadiusKm: 20,
    ratingSum: 8.2,
    ratingCount: 2,
    ratingAvg: 4.1,
  });
  await seedProvider("outside-search-radius", {
    serviceLocation: {
      input: "123 King St W, Toronto, ON",
      formattedAddress: "123 King St W, Toronto, ON, Canada",
      lat: 43.7648,
      lng: -79.3962,
    },
    serviceRadiusKm: 50,
  });
}

function searchUrl(address: string, radiusKm: string, q = ""): string {
  const query = new URLSearchParams({ address, radiusKm });
  if (q) query.set("q", q);
  return `http://localhost:3000/api/search?${query.toString()}`;
}

describe("GET /api/search", () => {
  beforeEach(async () => {
    await resetEmulator();
    await seedSearchProviders();
  });

  it("returns only providers satisfying both radii, sorted near to far then by rating", async () => {
    const response = await searchRoute(
      new Request(searchUrl("M5V 2T6", "10")),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      origin: { formattedAddress: string };
      results: Array<Record<string, unknown>>;
    };
    expect(body.origin.formattedAddress).toContain("M5V 2T6");
    expect(body.results.map((result) => result.uid)).toEqual([
      "near",
      "far-high",
      "far-low",
    ]);
    expect(Number(body.results[0].distanceKm)).toBeCloseTo(1.11, 1);
    expect(Number(body.results[1].distanceKm)).toBeCloseTo(8.9, 0);
    expect(body.results[1].distanceKm).toBeLessThan(
      Number(body.results[2].distanceKm) + 0.000001,
    );
    for (const result of body.results) {
      expect(result).not.toHaveProperty("location");
      expect(result).not.toHaveProperty("serviceLocation");
      expect(result).not.toHaveProperty("contactEmail");
    }
    const raw = JSON.stringify(body.results);
    expect(raw).not.toContain("@example.com");
    expect(raw).not.toContain("123 King St W");
    expect(raw).not.toContain("43.6548");
  });

  it("filters by localized category, custom category, and title case-insensitively", async () => {
    const zh = await searchRoute(
      new Request(searchUrl("M5V 2T6", "10", "居家清洁")),
    );
    expect(
      ((await zh.json()) as { results: Array<{ uid: string }> }).results.map(
        (result) => result.uid,
      ),
    ).toEqual(["near"]);

    const custom = await searchRoute(
      new Request(searchUrl("M5V 2T6", "10", "BIKE TUNING")),
    );
    expect(
      (
        (await custom.json()) as { results: Array<{ uid: string }> }
      ).results.map((result) => result.uid),
    ).toEqual(["far-high"]);
  });

  it("returns guest-friendly field errors for missing address, bad radius, and unknown address", async () => {
    const missing = await searchRoute(new Request(searchUrl("", "10")));
    expect(missing.status).toBe(400);
    expect(await missing.json()).toEqual({
      error: { code: "INVALID_INPUT", field: "address" },
    });

    const radius = await searchRoute(
      new Request(searchUrl("M5V 2T6", "10.5")),
    );
    expect(radius.status).toBe(400);
    expect(await radius.json()).toEqual({
      error: { code: "INVALID_INPUT", field: "radiusKm" },
    });

    const address = await searchRoute(
      new Request(searchUrl("No Such Place", "10")),
    );
    expect(address.status).toBe(400);
    expect(await address.json()).toEqual({
      error: { code: "ADDRESS_NOT_FOUND", field: "address" },
    });
  });
});

describe("provider month availability", () => {
  const now = DateTime.fromISO("2026-12-24T09:00", { zone: TZ }).toJSDate();
  const afternoonWeekday: Availability = {
    weekday: { enabled: true, start: "14:00", end: "18:00" },
    weekend: { enabled: true, start: "10:00", end: "12:00" },
  };

  beforeEach(async () => {
    await resetEmulator();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("derives morning/afternoon for weekday and weekend from the provider window", async () => {
    await seedProvider("calendar-provider", {
      availability: afternoonWeekday,
    });
    const month = await getProviderMonth(
      "calendar-provider",
      "2026-12",
      now,
    );
    expect(month.month).toBe("2026-12");
    expect(month.today).toBe("2026-12-24");
    expect(month.days["2026-12-28"]).toEqual({
      dayType: "weekday",
      periods: { morning: "unavailable", afternoon: "available" },
    });
    expect(month.days["2026-12-26"]).toEqual({
      dayType: "weekend",
      periods: { morning: "available", afternoon: "unavailable" },
    });
    expect(month.days["2026-12-23"].periods).toEqual({
      morning: "unavailable",
      afternoon: "unavailable",
    });
  });

  it("marks an offered period booked when its deterministic slot lock exists", async () => {
    await seedProvider("locked-provider", { availability: afternoonWeekday });
    await getAdminDb()
      .collection("slotLocks")
      .doc(slotLockId("locked-provider", "2026-12-28", "afternoon"))
      .set({
        bookingId: "booking-1",
        providerId: "locked-provider",
        bookerId: "booker-1",
        date: "2026-12-28",
        period: "afternoon",
        createdAt: now,
      });
    const month = await getProviderMonth(
      "locked-provider",
      "2026-12",
      now,
    );
    expect(month.days["2026-12-28"].periods.afternoon).toBe("booked");
    expect(month.days["2026-12-29"].periods.afternoon).toBe("available");
  });

  it("marks disabled weekends unavailable and enforces same-day lead time", async () => {
    const weekdayAllDay: Availability = {
      weekday: { enabled: true, start: "09:00", end: "17:00" },
      weekend: { enabled: false, start: "09:00", end: "17:00" },
    };
    await seedProvider("lead-provider", { availability: weekdayAllDay });
    const lateMorning = DateTime.fromISO("2026-12-24T11:15", {
      zone: TZ,
    }).toJSDate();
    const month = await getProviderMonth(
      "lead-provider",
      "2026-12",
      lateMorning,
    );
    expect(month.days["2026-12-24"].periods.morning).toBe("unavailable");
    expect(month.days["2026-12-24"].periods.afternoon).toBe("available");
    expect(month.days["2026-12-26"].periods).toEqual({
      morning: "unavailable",
      afternoon: "unavailable",
    });
  });

  it("rejects invalid month and unknown provider in the API", async () => {
    await seedProvider("route-provider", { availability: afternoonWeekday });
    const badMonth = await availabilityRoute(
      new Request(
        "http://localhost:3000/api/providers/route-provider/availability?month=2026-13",
      ),
      { params: Promise.resolve({ id: "route-provider" }) },
    );
    expect(badMonth.status).toBe(400);
    expect(await badMonth.json()).toEqual({
      error: { code: "INVALID_INPUT", field: "month" },
    });

    const missing = await availabilityRoute(
      new Request("http://localhost:3000/api/providers/nope/availability"),
      { params: Promise.resolve({ id: "nope" }) },
    );
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({
      error: { code: "PROVIDER_NOT_FOUND" },
    });
  });

  it("serves a full month of public availability through the route", async () => {
    await seedProvider("route-provider", { availability: afternoonWeekday });
    const month = DateTime.now().setZone(TZ).toFormat("yyyy-MM");
    const response = await availabilityRoute(
      new Request(
        `http://localhost:3000/api/providers/route-provider/availability?month=${month}`,
      ),
      { params: Promise.resolve({ id: "route-provider" }) },
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      month: string;
      days: Record<string, unknown>;
    };
    expect(body.month).toBe(month);
    expect(Object.keys(body.days).length).toBe(
      DateTime.fromFormat(month, "yyyy-MM", { zone: TZ }).daysInMonth,
    );
    expect(JSON.stringify(body)).not.toContain("contactEmail");
  });
});
