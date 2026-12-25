import { beforeEach, describe, expect, it, vi } from "vitest";
import { PUT as putOwnProfile } from "@/app/api/provider/profile/route";
import { getAdminDb, getAdminStorage } from "@/lib/server/firebase-admin";
import type { OwnProviderProfile } from "@/lib/server/providers";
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

const service = {
  clientKey: "draft-main",
  category: "cleaning",
  serviceTitle: "Home cleaning",
  description: "A careful clean for busy neighbours.",
  priceCents: 5500,
  serviceRadiusKm: 15,
  availability: {
    weekday: { enabled: true, start: "09:00", end: "17:00" },
    weekend: { enabled: true, start: "10:00", end: "16:00" },
  },
};

const profile = {
  revision: null,
  displayName: "Maya Rivera",
  contactEmail: "maya@example.com",
  serviceAddress: "123 King St W, Toronto, ON",
  services: [service],
};

describe("provider profile and review concurrency", () => {
  beforeEach(async () => {
    await resetEmulator();
  });

  it("does not overwrite the selected service's rating committed while the profile is geocoding", async () => {
    const provider = await signUpTestUser("Maya Provider");
    const initialForm = new FormData();
    initialForm.set("profile", JSON.stringify(profile));
    initialForm.set("photo:draft-main", tinyPngFile("work.png"));
    const createdResponse = await putOwnProfile(
      new Request("http://localhost:3000/api/provider/profile", {
        method: "PUT",
        headers: { authorization: provider.headers.authorization },
        body: initialForm,
      }),
    );
    expect(createdResponse.status).toBe(200);
    const created = (
      (await createdResponse.json()) as { profile: OwnProviderProfile }
    ).profile;
    const createdService = created.services[0];

    const booker = await signUpTestUser("Alex Booker");
    await seedUserRecord(booker.uid, "Alex Booker");
    const bookingId = await seedBookingRecord({
      providerId: provider.uid,
      serviceId: createdService.id,
      bookerId: booker.uid,
      date: isoYesterday(),
      status: "confirmed",
      withLocks: false,
    });

    const updateForm = new FormData();
    updateForm.set(
      "profile",
      JSON.stringify({
        revision: created.revision,
        displayName: created.displayName,
        contactEmail: created.contactEmail,
        serviceAddress: created.serviceLocation.input,
        services: [
          {
            clientKey: createdService.id,
            id: createdService.id,
            category: createdService.category,
            serviceTitle: "Gentle home cleaning",
            description: createdService.description,
            priceCents: createdService.priceCents,
            serviceRadiusKm: createdService.serviceRadiusKm,
            availability: createdService.availability,
          },
        ],
      }),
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
    expect(raw.data()?.services[0]).toMatchObject({
      id: createdService.id,
      serviceTitle: "Gentle home cleaning",
      ratingSum: 5,
      ratingCount: 1,
      ratingAvg: 5,
    });
  });

  it("deletes a newly uploaded photo when another editor bumps the revision during geocoding", async () => {
    const provider = await signUpTestUser("Maya Provider");
    const initialForm = new FormData();
    initialForm.set("profile", JSON.stringify(profile));
    initialForm.set("photo:draft-main", tinyPngFile("work.png"));
    const createdResponse = await putOwnProfile(
      new Request("http://localhost:3000/api/provider/profile", {
        method: "PUT",
        headers: { authorization: provider.headers.authorization },
        body: initialForm,
      }),
    );
    expect(createdResponse.status).toBe(200);
    const created = (
      (await createdResponse.json()) as { profile: OwnProviderProfile }
    ).profile;
    const createdService = created.services[0];
    const providerRef = getAdminDb().collection("providers").doc(provider.uid);
    const bucket = getAdminStorage().bucket();
    const [filesBefore] = await bucket.getFiles({
      prefix: `providers/${provider.uid}/`,
    });

    const pendingForm = new FormData();
    pendingForm.set(
      "profile",
      JSON.stringify({
        revision: created.revision,
        displayName: created.displayName,
        contactEmail: created.contactEmail,
        serviceAddress: created.serviceLocation.input,
        services: [
          {
            clientKey: createdService.id,
            id: createdService.id,
            category: createdService.category,
            serviceTitle: "A rename that must lose the race",
            description: createdService.description,
            priceCents: createdService.priceCents,
            serviceRadiusKm: createdService.serviceRadiusKm,
            availability: createdService.availability,
          },
        ],
      }),
    );
    pendingForm.set(
      `photo:${createdService.id}`,
      tinyPngFile("pending-replacement.png"),
    );
    const pendingSave = putOwnProfile(
      new Request("http://localhost:3000/api/provider/profile", {
        method: "PUT",
        headers: { authorization: provider.headers.authorization },
        body: pendingForm,
      }),
    );
    await new Promise((resolve) => setTimeout(resolve, 250));
    await providerRef.update({ revision: created.revision + 1 });

    const saved = await pendingSave;
    expect(saved.status).toBe(409);
    expect(await saved.json()).toEqual({
      error: { code: "PROFILE_CONFLICT" },
    });
    const [filesAfter] = await bucket.getFiles({
      prefix: `providers/${provider.uid}/`,
    });
    expect(filesAfter.map((file) => file.name).sort()).toEqual(
      filesBefore.map((file) => file.name).sort(),
    );
    const raw = await providerRef.get();
    expect(raw.data()?.services[0].serviceTitle).toBe("Home cleaning");
    expect(raw.data()?.revision).toBe(created.revision + 1);
  });
});
