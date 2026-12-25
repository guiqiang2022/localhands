import { DateTime } from "luxon";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as searchRoute } from "@/app/api/search/route";
import { GET as availabilityRoute } from "@/app/api/providers/[id]/availability/route";
import { getAdminDb } from "@/lib/server/firebase-admin";
import { getProviderMonth } from "@/lib/server/availability-service";
import { slotLockId } from "@/lib/server/ids";
import { seedProviderRecord } from "./test-data";
import type { Availability } from "@/lib/domain/types";
import { resetEmulator } from "./helpers";

const TZ = "America/Toronto";
const sharedLocation = {
  input: "123 King St W, Toronto, ON",
  formattedAddress: "123 King St W, Toronto, ON, Canada",
  lat: 43.6548,
  lng: -79.3962,
};

async function seedSearchProviders(): Promise<void> {
  await seedProviderRecord("near", {
    displayName: "Provider near",
    serviceLocation: sharedLocation,
    services: [
      {
        id: "svc-main",
        serviceTitle: "Home cleaning",
        category: "cleaning",
        serviceRadiusKm: 5,
        ratingSum: 12,
        ratingCount: 3,
        ratingAvg: 4,
      },
    ],
  });
  await seedProviderRecord("too-far-for-provider", {
    displayName: "Provider too far",
    serviceLocation: { ...sharedLocation, lat: 43.6848 },
    services: [
      {
        id: "svc-main",
        serviceTitle: "Garden rescue",
        category: "gardening",
        serviceRadiusKm: 2,
      },
    ],
  });
  await seedProviderRecord("far-high", {
    displayName: "Provider far high",
    serviceLocation: { ...sharedLocation, lat: 43.7248 },
    services: [
      {
        id: "svc-main",
        serviceTitle: "Two-wheel check",
        description: "Chain and brake tuning for city bikes.",
        category: "other",
        customCategory: "Bike tuning",
        serviceRadiusKm: 20,
        ratingSum: 9.8,
        ratingCount: 2,
        ratingAvg: 4.9,
      },
    ],
  });
  await seedProviderRecord("far-low", {
    displayName: "Provider far low",
    serviceLocation: { ...sharedLocation, lat: 43.7248 },
    services: [
      {
        id: "svc-main",
        serviceTitle: "Dog walks",
        category: "pet-care",
        serviceRadiusKm: 20,
        ratingSum: 8.2,
        ratingCount: 2,
        ratingAvg: 4.1,
      },
    ],
  });
  await seedProviderRecord("outside-search-radius", {
    displayName: "Provider outside",
    serviceLocation: { ...sharedLocation, lat: 43.7648 },
    services: [{ id: "svc-main", serviceRadiusKm: 50 }],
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

  it("returns only service candidates satisfying both radii, sorted near to far then by rating", async () => {
    const response = await searchRoute(
      new Request(searchUrl("M5V 2T6", "10")),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      origin: { formattedAddress: string };
      results: Array<Record<string, unknown>>;
    };
    expect(body.origin.formattedAddress).toContain("M5V 2T6");
    expect(body.results.map((result) => result.providerId)).toEqual([
      "near",
      "far-high",
      "far-low",
    ]);
    expect(body.results.every((result) => result.serviceId === "svc-main")).toBe(
      true,
    );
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
      (
        (await zh.json()) as {
          results: Array<{ providerId: string }>;
        }
      ).results.map((result) => result.providerId),
    ).toEqual(["near"]);

    const custom = await searchRoute(
      new Request(searchUrl("M5V 2T6", "10", "BIKE TUNING")),
    );
    expect(
      (
        (await custom.json()) as {
          results: Array<{ providerId: string }>;
        }
      ).results.map((result) => result.providerId),
    ).toEqual(["far-high"]);
  });

  it("returns separate results for multiple matching services from one provider with their own fields and ratings", async () => {
    await seedProviderRecord("multi-search", {
      displayName: "Maya Multi",
      serviceLocation: { ...sharedLocation, lat: 43.6448 },
      services: [
        {
          id: "svc-clean",
          category: "cleaning",
          serviceTitle: "Home cleaning",
          priceCents: 5500,
          serviceRadiusKm: 5,
          ratingSum: 9,
          ratingCount: 2,
          ratingAvg: 4.5,
        },
        {
          id: "svc-garden",
          category: "gardening",
          serviceTitle: "Garden rescue",
          priceCents: 3500,
          serviceRadiusKm: 1,
          ratingSum: 7,
          ratingCount: 2,
          ratingAvg: 3.5,
        },
      ],
    });
    const response = await searchRoute(
      new Request(searchUrl("M5V 2T6", "10")),
    );
    const body = (await response.json()) as {
      results: Array<{
        providerId: string;
        serviceId: string;
        serviceTitle: string;
        priceCents: number;
        ratingAvg: number;
        ratingCount: number;
      }>;
    };
    expect(
      body.results
        .filter((result) => result.providerId === "multi-search")
        .map((result) => ({
          serviceId: result.serviceId,
          serviceTitle: result.serviceTitle,
          priceCents: result.priceCents,
          ratingAvg: result.ratingAvg,
          ratingCount: result.ratingCount,
        })),
    ).toEqual([
      {
        serviceId: "svc-clean",
        serviceTitle: "Home cleaning",
        priceCents: 5500,
        ratingAvg: 4.5,
        ratingCount: 2,
      },
      {
        serviceId: "svc-garden",
        serviceTitle: "Garden rescue",
        priceCents: 3500,
        ratingAvg: 3.5,
        ratingCount: 2,
      },
    ]);

    const filtered = await searchRoute(
      new Request(searchUrl("M5V 2T6", "10", "garden rescue")),
    );
    expect(
      (
        (await filtered.json()) as {
          results: Array<{ providerId: string; serviceId: string }>;
        }
      ).results.map((result) => `${result.providerId}:${result.serviceId}`),
    ).toEqual(["multi-search:svc-garden"]);

    const radiusIsolated = await searchRoute(
      new Request(searchUrl("M5B 2H1", "10")),
    );
    expect(
      (
        (await radiusIsolated.json()) as {
          results: Array<{ providerId: string; serviceId: string }>;
        }
      ).results
        .filter((result) => result.providerId === "multi-search")
        .map((result) => result.serviceId),
    ).toEqual(["svc-clean"]);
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

  it("derives morning/afternoon for weekday and weekend from the selected service window", async () => {
    await seedProviderRecord("calendar-provider", {
      services: [{ id: "svc-a", availability: afternoonWeekday }],
    });
    const month = await getProviderMonth(
      "calendar-provider",
      "svc-a",
      "2026-12",
      now,
    );
    expect(month.serviceId).toBe("svc-a");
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
    await seedProviderRecord("locked-provider", {
      services: [{ id: "svc-a", availability: afternoonWeekday }],
    });
    await getAdminDb()
      .collection("slotLocks")
      .doc(slotLockId("locked-provider", "2026-12-28", "afternoon"))
      .set({
        bookingId: "booking-1",
        providerId: "locked-provider",
        serviceId: "svc-a",
        bookerId: "booker-1",
        date: "2026-12-28",
        period: "afternoon",
        createdAt: now,
      });
    const month = await getProviderMonth(
      "locked-provider",
      "svc-a",
      "2026-12",
      now,
    );
    expect(month.days["2026-12-28"].periods.afternoon).toBe("booked");
    expect(month.days["2026-12-29"].periods.afternoon).toBe("available");
  });

  it("shows each service's own offer while a provider-wide lock blocks the same period on another service", async () => {
    const allDay: Availability = {
      weekday: { enabled: true, start: "09:00", end: "17:00" },
      weekend: { enabled: true, start: "10:00", end: "16:00" },
    };
    await seedProviderRecord("multi-cal", {
      services: [
        { id: "svc-a", availability: afternoonWeekday },
        { id: "svc-b", availability: allDay },
      ],
    });
    await getAdminDb()
      .collection("slotLocks")
      .doc(slotLockId("multi-cal", "2026-12-28", "afternoon"))
      .set({
        bookingId: "booking-from-a",
        providerId: "multi-cal",
        serviceId: "svc-a",
        bookerId: "booker-1",
        date: "2026-12-28",
        period: "afternoon",
        createdAt: now,
      });

    const a = await getProviderMonth("multi-cal", "svc-a", "2026-12", now);
    const b = await getProviderMonth("multi-cal", "svc-b", "2026-12", now);
    expect(a.days["2026-12-28"].periods).toEqual({
      morning: "unavailable",
      afternoon: "booked",
    });
    expect(b.days["2026-12-28"].periods).toEqual({
      morning: "available",
      afternoon: "booked",
    });
    expect(a.days["2026-12-29"].periods.afternoon).toBe("available");
    expect(b.days["2026-12-29"].periods).toEqual({
      morning: "available",
      afternoon: "available",
    });
  });

  it("marks disabled weekends unavailable and enforces same-day lead time", async () => {
    const weekdayAllDay: Availability = {
      weekday: { enabled: true, start: "09:00", end: "17:00" },
      weekend: { enabled: false, start: "09:00", end: "17:00" },
    };
    await seedProviderRecord("lead-provider", {
      services: [{ id: "svc-a", availability: weekdayAllDay }],
    });
    const lateMorning = DateTime.fromISO("2026-12-24T11:15", {
      zone: TZ,
    }).toJSDate();
    const month = await getProviderMonth(
      "lead-provider",
      "svc-a",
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

  it("rejects invalid month, missing serviceId, unknown provider, and unknown service in the API", async () => {
    await seedProviderRecord("route-provider", {
      services: [{ id: "svc-main", availability: afternoonWeekday }],
    });
    const badMonth = await availabilityRoute(
      new Request(
        "http://localhost:3000/api/providers/route-provider/availability?serviceId=svc-main&month=2026-13",
      ),
      { params: Promise.resolve({ id: "route-provider" }) },
    );
    expect(badMonth.status).toBe(400);
    expect(await badMonth.json()).toEqual({
      error: { code: "INVALID_INPUT", field: "month" },
    });

    const noService = await availabilityRoute(
      new Request(
        "http://localhost:3000/api/providers/route-provider/availability",
      ),
      { params: Promise.resolve({ id: "route-provider" }) },
    );
    expect(noService.status).toBe(400);
    expect(await noService.json()).toEqual({
      error: { code: "INVALID_INPUT", field: "serviceId" },
    });

    const unknownService = await availabilityRoute(
      new Request(
        "http://localhost:3000/api/providers/route-provider/availability?serviceId=nope",
      ),
      { params: Promise.resolve({ id: "route-provider" }) },
    );
    expect(unknownService.status).toBe(404);
    expect(await unknownService.json()).toEqual({
      error: { code: "SERVICE_NOT_FOUND", field: "serviceId" },
    });

    const missing = await availabilityRoute(
      new Request(
        "http://localhost:3000/api/providers/nope/availability?serviceId=svc-main",
      ),
      { params: Promise.resolve({ id: "nope" }) },
    );
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({
      error: { code: "PROVIDER_NOT_FOUND" },
    });
  });

  it("serves a full month of public availability through the route", async () => {
    await seedProviderRecord("route-provider", {
      services: [{ id: "svc-main", availability: afternoonWeekday }],
    });
    const month = DateTime.now().setZone(TZ).toFormat("yyyy-MM");
    const response = await availabilityRoute(
      new Request(
        `http://localhost:3000/api/providers/route-provider/availability?serviceId=svc-main&month=${month}`,
      ),
      { params: Promise.resolve({ id: "route-provider" }) },
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      serviceId: string;
      month: string;
      days: Record<string, unknown>;
    };
    expect(body.serviceId).toBe("svc-main");
    expect(body.month).toBe(month);
    expect(Object.keys(body.days).length).toBe(
      DateTime.fromFormat(month, "yyyy-MM", { zone: TZ }).daysInMonth,
    );
    expect(JSON.stringify(body)).not.toContain("contactEmail");
  });
});
