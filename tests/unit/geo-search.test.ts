import { describe, expect, it } from "vitest";
import { CATEGORY_IDS, categoryLabel } from "@/lib/domain/categories";
import { haversineKm } from "@/lib/domain/geo";
import { searchProviders } from "@/lib/domain/search";
import type { GeoPoint } from "@/lib/domain/types";

const origin: GeoPoint = { lat: 0, lng: 0 };

function candidate(
  uid: string,
  distanceDegrees: number,
  overrides: Partial<Parameters<typeof searchProviders>[0][number]> = {},
) {
  return {
    uid,
    displayName: `Provider ${uid}`,
    category: "cleaning" as const,
    customCategory: undefined,
    serviceTitle: "Home cleaning",
    description: "A careful and friendly home cleaning service.",
    priceCents: 5000,
    currency: "CAD",
    workPhotoUrl: `/api/images/providers/${uid}/work/photo.png`,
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
  it("requires both the searcher's radius and the provider's service radius", () => {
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
    expect(results.map((result) => result.uid)).toEqual(["nearby", "in-range"]);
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

  it("sorts by distance then rating then uid", () => {
    const results = searchProviders(
      [
        candidate("low-rated", 0.08, { ratingAvg: 3 }),
        candidate("high-rated", 0.08, { ratingAvg: 5 }),
        candidate("b-tie", 0.08, { ratingAvg: 4 }),
        candidate("a-tie", 0.08, { ratingAvg: 4 }),
        candidate("closest", 0.01, { ratingAvg: 1 }),
      ],
      origin,
      { radiusKm: 100, query: "" },
    );
    expect(results.map((result) => result.uid)).toEqual([
      "closest",
      "high-rated",
      "a-tie",
      "b-tie",
      "low-rated",
    ]);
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
      }).map((result) => result.uid),
    ).toEqual(["cleaner"]);
    expect(
      searchProviders(providers, origin, {
        radiusKm: 10,
        query: "HOME CLEANING",
      }).map((result) => result.uid),
    ).toContain("cleaner");
    expect(
      searchProviders(providers, origin, {
        radiusKm: 10,
        query: "BIKE TUNING",
      }).map((result) => result.uid),
    ).toEqual(["bike"]);
    expect(
      searchProviders(providers, origin, {
        radiusKm: 10,
        query: "TWO-WHEEL",
      }).map((result) => result.uid),
    ).toEqual(["bike"]);
    expect(
      searchProviders(providers, origin, {
        radiusKm: 10,
        query: "自行车",
      }).map((result) => result.uid),
    ).toEqual(["bike"]);
    expect(
      searchProviders(providers, origin, {
        radiusKm: 10,
        query: "PET CARE",
      }).map((result) => result.uid),
    ).toEqual(["pet"]);
  });

  it("treats a whitespace-only query as no filter", () => {
    const providers = [candidate("one", 0.01)];
    expect(
      searchProviders(providers, origin, { radiusKm: 10, query: "   " }),
    ).toHaveLength(1);
  });
});
