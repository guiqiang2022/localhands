import { beforeEach, describe, expect, it, vi } from "vitest";
import { PUT as putOwnProfile } from "@/app/api/provider/profile/route";
import { getAdminDb } from "@/lib/server/firebase-admin";
import { createReview } from "@/lib/server/reviews";
import { tinyPngFile } from "../fixtures/tiny-png";
import { resetEmulator, signUpTestUser } from "./helpers";
import {
  isoYesterday,
  seedBookingRecord,
  seedUserRecord,
} from "./test-data";

vi.mock("@/lib/server/geocoder", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/server/geocoder")>();
  return {
    ...actual,
    getDefaultGeocoder: () => {
      const real = actual.getDefaultGeocoder();
      return {
        async geocode(query: string) {
          await new Promise((resolve) => setTimeout(resolve, 800));
          return real.geocode(query);
        },
      };
    },
  };
});

const profile = {
  displayName: "Maya Rivera",
  contactEmail: "maya@example.com",
  category: "cleaning",
  serviceTitle: "Home cleaning",
  description: "A careful clean for busy neighbours.",
  priceCents: 5500,
  serviceAddress: "123 King St W, Toronto, ON",
  serviceRadiusKm: 15,
  availability: {
    weekday: { enabled: true, start: "09:00", end: "17:00" },
    weekend: { enabled: true, start: "10:00", end: "16:00" },
  },
};

describe("provider profile and review concurrency", () => {
  beforeEach(async () => {
    await resetEmulator();
  });

  it("does not overwrite rating aggregates committed while the profile is geocoding", async () => {
    const provider = await signUpTestUser("Maya Provider");
    const initialForm = new FormData();
    initialForm.set("profile", JSON.stringify(profile));
    initialForm.set("photo", tinyPngFile("work.png"));
    const created = await putOwnProfile(
      new Request("http://localhost:3000/api/provider/profile", {
        method: "PUT",
        headers: { authorization: provider.headers.authorization },
        body: initialForm,
      }),
    );
    expect(created.status).toBe(200);

    const booker = await signUpTestUser("Alex Booker");
    await seedUserRecord(booker.uid, "Alex Booker");
    const bookingId = await seedBookingRecord({
      providerId: provider.uid,
      bookerId: booker.uid,
      date: isoYesterday(),
      status: "confirmed",
      withLocks: false,
    });

    const updateForm = new FormData();
    updateForm.set(
      "profile",
      JSON.stringify({ ...profile, serviceTitle: "Gentle home cleaning" }),
    );
    const pendingSave = putOwnProfile(
      new Request("http://localhost:3000/api/provider/profile", {
        method: "PUT",
        headers: { authorization: provider.headers.authorization },
        body: updateForm,
      }),
    );
    // The route has read the provider and is now waiting for geocoding.
    await new Promise((resolve) => setTimeout(resolve, 250));
    await createReview(booker.uid, bookingId, {
      rating: 5,
      comment: "",
      photoPaths: [],
    });

    const saved = await pendingSave;
    expect(saved.status).toBe(200);
    const raw = await getAdminDb()
      .collection("providers")
      .doc(provider.uid)
      .get();
    expect(raw.data()).toMatchObject({
      serviceTitle: "Gentle home cleaning",
      ratingSum: 5,
      ratingCount: 1,
      ratingAvg: 5,
    });
  });
});
