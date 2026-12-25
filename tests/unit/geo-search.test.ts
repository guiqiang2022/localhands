import { describe, expect, it } from "vitest";
import { CATEGORY_IDS, categoryLabel } from "@/lib/domain/categories";
import { haversineKm } from "@/lib/domain/geo";
import { searchProviders } from "@/lib/domain/search";
import type { GeoPoint } from "@/lib/domain/types";

const origin: GeoPoint = { lat: 0, lng: 0 };

function candidate(
  providerId: string,
  distanceDegrees: number,
  overrides: Partial<Parameters<typeof searchProviders>[0][number]> = {},
) {
  return {
    providerId,
    serviceId: providerId,
    displayName: `Provider ${providerId}`,
    category: "cleaning" as const,
    customCategory: undefined,
    serviceTitle: "Home cleaning",
    description: "A careful and friendly home cleaning service.",
    priceCents: 5000,
    currency: "CAD",
    workPhotoUrl: `/api/images/providers/${providerId}/work/photo.png`,
    serviceRadiusKm: 20,
    ratingAvg: 4.5,
    ratingCount: 2,
    location: { lat: distanceDegrees, lng: 0 },
    ...overrides,
  };
}

describe("haversineKm", () => {
  it("uses the spherical earth distance", () => {
    expect(haversineKm({ lat: 0, lng: 0 }, { lat: 1, lng: 0 })).toBeCloseTo(
      111.19,
      1,
    );
    expect(haversineKm(origin, origin)).toBe(0);
  });
});

describe("category labels", () => {
  it("exposes all predefined categories in both languages", () => {
    expect(CATEGORY_IDS).toContain("other");
    expect(CATEGORY_IDS).toHaveLength(10);
    expect(categoryLabel("en", "cleaning")).toBe("Home cleaning");
    expect(categoryLabel("zh", "cleaning")).toBe("居家清洁");
  });
});

describe("searchProviders", () => {
  it("requires both the searcher's radius and the service's own radius", () => {
    const nearby = candidate("nearby", 0.01);
    const tooFarForProvider = candidate("small-radius", 0.04, {
      serviceRadiusKm: 2,
    });
    const inRange = candidate("in-range", 0.08);
    const tooFarForSearch = candidate("far", 0.12);
    const results = searchProviders(
      [tooFarForSearch, inRange, tooFarForProvider, nearby],
      origin,
      { radiusKm: 10, query: "" },
    );
    expect(results.map((result) => result.serviceId)).toEqual([
      "nearby",
      "in-range",
    ]);
    expect(results[0].distanceKm).toBeCloseTo(1.11, 1);
    expect("location" in results[0]).toBe(false);
  });

  it("includes both exact-distance boundaries and excludes just beyond them", () => {
    const provider = candidate("edge", 0.01);
    const distance = haversineKm(origin, provider.location);
    expect(
      searchProviders([provider], origin, { radiusKm: distance, query: "" }),
    ).toHaveLength(1);
    expect(
      searchProviders([provider], origin, {
        radiusKm: distance - 0.0001,
        query: "",
      }),
    ).toHaveLength(0);
    expect(
      searchProviders(
        [{ ...provider, serviceRadiusKm: distance }],
        origin,
        { radiusKm: 10, query: "" },
      ),
    ).toHaveLength(1);
    expect(
      searchProviders(
        [{ ...provider, serviceRadiusKm: distance - 0.0001 }],
        origin,
        { radiusKm: 10, query: "" },
      ),
    ).toHaveLength(0);
  });

  it("sorts by distance, then the service's rating, then provider and service IDs", () => {
    const results = searchProviders(
      [
        candidate("low-rated", 0.08, { ratingAvg: 3 }),
        candidate("high-rated", 0.08, { ratingAvg: 5 }),
        candidate("b-tie", 0.08, { ratingAvg: 4 }),
        candidate("a-tie", 0.08, { ratingAvg: 4 }),
        candidate("closest", 0.01, { ratingAvg: 1 }),
        candidate("same-provider", 0.08, {
          serviceId: "z-service",
          ratingAvg: 4,
        }),
        candidate("same-provider", 0.08, {
          serviceId: "a-service",
          ratingAvg: 4,
        }),
      ],
      origin,
      { radiusKm: 100, query: "" },
    );
    expect(results.map((result) => result.serviceId)).toEqual([
      "closest",
      "high-rated",
      "a-tie",
      "b-tie",
      "a-service",
      "z-service",
      "low-rated",
    ]);
  });

  it("returns one search result per matching service with that service's own details", () => {
    const results = searchProviders(
      [
        candidate("maya", 0.05, {
          serviceId: "maya-cleaning",
          serviceTitle: "Home cleaning",
          priceCents: 5500,
          ratingAvg: 5,
          ratingCount: 1,
        }),
        candidate("maya", 0.05, {
          serviceId: "maya-garden",
          category: "gardening",
          serviceTitle: "Garden rescue",
          priceCents: 3500,
          ratingAvg: 3,
          ratingCount: 2,
        }),
      ],
      origin,
      { radiusKm: 10, query: "" },
    );

    expect(
      results.map((result) => ({
        providerId: result.providerId,
        serviceId: result.serviceId,
        serviceTitle: result.serviceTitle,
        priceCents: result.priceCents,
        ratingAvg: result.ratingAvg,
        ratingCount: result.ratingCount,
      })),
    ).toEqual([
      {
        providerId: "maya",
        serviceId: "maya-cleaning",
        serviceTitle: "Home cleaning",
        priceCents: 5500,
        ratingAvg: 5,
        ratingCount: 1,
      },
      {
        providerId: "maya",
        serviceId: "maya-garden",
        serviceTitle: "Garden rescue",
        priceCents: 3500,
        ratingAvg: 3,
        ratingCount: 2,
      },
    ]);
  });

  it("matches keywords against only each service's own title, description, and category", () => {
    const candidates = [
      candidate("maya", 0.01, {
        serviceId: "maya-cleaning",
        category: "cleaning",
        serviceTitle: "Quiet home reset",
        description: "We tidy the kitchen and floors.",
      }),
      candidate("maya", 0.01, {
        serviceId: "maya-garden",
        category: "gardening",
        serviceTitle: "Garden rescue",
        description: "We prune the roses and mow the lawn.",
      }),
    ];

    expect(
      searchProviders(candidates, origin, {
        radiusKm: 10,
        query: "GARDEN",
      }).map((result) => result.serviceId),
    ).toEqual(["maya-garden"]);
    expect(
      searchProviders(candidates, origin, {
        radiusKm: 10,
        query: "kitchen",
      }).map((result) => result.serviceId),
    ).toEqual(["maya-cleaning"]);
  });

  it("matches localized category labels, custom category, title, and description without case", () => {
    const providers = [
      candidate("cleaner", 0.01, {
        category: "cleaning",
        serviceTitle: "Quiet home reset",
        description: "We tidy the kitchen and floors.",
        ratingAvg: 4,
      }),
      candidate("bike", 0.02, {
        category: "other",
        customCategory: "Bike tuning",
        serviceTitle: "Two-wheel check",
        description: "链条和自行车刹车调整。",
        ratingAvg: 4,
      }),
      candidate("pet", 0.03, {
        category: "pet-care",
        serviceTitle: "Lunchtime dog walks",
        description: "A calm walk around the block.",
        ratingAvg: 4,
      }),
    ];

    expect(
      searchProviders(providers, origin, {
        radiusKm: 10,
        query: "  居家清洁  ",
      }).map((result) => result.serviceId),
    ).toEqual(["cleaner"]);
    expect(
      searchProviders(providers, origin, {
        radiusKm: 10,
        query: "HOME CLEANING",
      }).map((result) => result.serviceId),
    ).toContain("cleaner");
    expect(
      searchProviders(providers, origin, {
        radiusKm: 10,
        query: "BIKE TUNING",
      }).map((result) => result.serviceId),
    ).toEqual(["bike"]);
    expect(
      searchProviders(providers, origin, {
        radiusKm: 10,
        query: "TWO-WHEEL",
      }).map((result) => result.serviceId),
    ).toEqual(["bike"]);
    expect(
      searchProviders(providers, origin, {
        radiusKm: 10,
        query: "自行车",
      }).map((result) => result.serviceId),
    ).toEqual(["bike"]);
    expect(
      searchProviders(providers, origin, {
        radiusKm: 10,
        query: "PET CARE",
      }).map((result) => result.serviceId),
    ).toEqual(["pet"]);
  });

  it("treats a whitespace-only query as no filter", () => {
    const providers = [candidate("one", 0.01)];
    expect(
      searchProviders(providers, origin, { radiusKm: 10, query: "   " }),
    ).toHaveLength(1);
  });
});
