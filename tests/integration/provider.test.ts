import { beforeEach, describe, expect, it } from "vitest";
import { GET as getOwnProfile, PUT as putOwnProfile } from "@/app/api/provider/profile/route";
import { GET as getPublicProvider } from "@/app/api/providers/[id]/route";
import { GET as getImage } from "@/app/api/images/[...path]/route";
import { getAdminDb, getAdminStorage } from "@/lib/server/firebase-admin";
import type { OwnProviderProfile } from "@/lib/server/providers";
import { readImage } from "@/lib/server/storage";
import { detectImageType } from "@/lib/domain/image";
import { tinyPngFile } from "../fixtures/tiny-png";
import { resetEmulator, signUpTestUser, type TestUser } from "./helpers";

const cleaningService = {
  clientKey: "draft-cleaning",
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

const gardenService = {
  clientKey: "draft-garden",
  category: "gardening",
  serviceTitle: "Garden rescue",
  description: "Help for the overgrown corner and tired beds.",
  priceCents: 3500,
  serviceRadiusKm: 8,
  availability: {
    weekday: { enabled: true, start: "08:00", end: "12:00" },
    weekend: { enabled: false, start: "10:00", end: "16:00" },
  },
};

type DraftService = {
  clientKey: string;
  id?: string;
  [key: string]: unknown;
};

type DraftProfile = {
  revision: number | null;
  displayName: string;
  contactEmail: string;
  contactPhone?: string;
  serviceAddress: string;
  services: DraftService[];
};

const profile: DraftProfile = {
  revision: null,
  displayName: "Maya Rivera",
  contactEmail: "maya@example.com",
  serviceAddress: "123 King St W, Toronto, ON",
  services: [cleaningService, gardenService],
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function photosFor(data: DraftProfile): Record<string, File> {
  return Object.fromEntries(
    data.services.map((service) => [
      service.clientKey,
      tinyPngFile(`${service.clientKey}.png`),
    ]),
  );
}

function putProfile(
  tester: TestUser,
  data: DraftProfile,
  photos: Record<string, File> = photosFor(data),
): Promise<Response> {
  const form = new FormData();
  form.set("profile", JSON.stringify(data));
  for (const [clientKey, file] of Object.entries(photos)) {
    form.append(`photo:${clientKey}`, file);
  }
  return putOwnProfile(
    new Request("http://localhost:3000/api/provider/profile", {
      method: "PUT",
      headers: { authorization: tester.headers.authorization },
      body: form,
    }),
  );
}

function editable(
  own: OwnProviderProfile,
  changes: Record<string, Partial<DraftService>> = {},
): DraftProfile {
  return {
    revision: own.revision,
    displayName: own.displayName,
    contactEmail: own.contactEmail,
    serviceAddress: own.serviceLocation.input,
    services: own.services.map((service) => ({
      clientKey: service.id,
      id: service.id,
      category: service.category,
      ...(service.customCategory
        ? { customCategory: service.customCategory }
        : {}),
      serviceTitle: service.serviceTitle,
      description: service.description,
      priceCents: service.priceCents,
      serviceRadiusKm: service.serviceRadiusKm,
      availability: service.availability,
      ...(changes[service.id] ?? {}),
    })),
  };
}

async function createProvider(
  tester: TestUser,
  data: DraftProfile = profile,
): Promise<OwnProviderProfile> {
  const response = await putProfile(tester, data);
  expect(response.status).toBe(200);
  const body = (await response.json()) as { profile: OwnProviderProfile };
  return body.profile;
}

async function imagePathsFor(uid: string): Promise<string[]> {
  const [files] = await getAdminStorage()
    .bucket()
    .getFiles({ prefix: `providers/${uid}/` });
  return files.map((file) => file.name).sort();
}

describe("provider onboarding API", () => {
  beforeEach(async () => {
    await resetEmulator();
  });

  it("requires auth and rejects invalid fields inside a service with the nested field name", async () => {
    const anonymous = await getOwnProfile(
      new Request("http://localhost:3000/api/provider/profile"),
    );
    expect(anonymous.status).toBe(401);

    const tester = await signUpTestUser();
    const invalid = await putProfile(tester, {
      ...profile,
      services: [{ ...cleaningService, priceCents: 0 }, gardenService],
    });
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toEqual({
      error: { code: "INVALID_INPUT", field: "services.0.priceCents" },
    });
  });

  it("requires a service-specific work photo for every new provider service", async () => {
    const tester = await signUpTestUser();
    const response = await putProfile(tester, profile, {
      "draft-cleaning": tinyPngFile(),
    });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: { code: "PHOTO_REQUIRED", field: "services.1.photo" },
    });
    expect(await imagePathsFor(tester.uid)).toEqual([]);
  });

  it("saves multiple services under one shared work base and returns private fields only to the owner", async () => {
    const tester = await signUpTestUser();
    const created = await createProvider(tester);
    expect(created).toMatchObject({
      uid: tester.uid,
      displayName: "Maya Rivera",
      contactEmail: "maya@example.com",
      locale: "en",
      revision: 1,
    });
    expect(created.serviceLocation).toMatchObject({
      input: "123 King St W, Toronto, ON",
      lat: 43.6487,
      lng: -79.3832,
    });
    expect(created.services).toHaveLength(2);

    const [cleaning, garden] = created.services;
    expect(cleaning).toMatchObject({
      category: "cleaning",
      serviceTitle: "Home cleaning",
      priceCents: 5500,
      serviceRadiusKm: 15,
      workPhotoContentType: "image/webp",
      ratingAvg: 0,
      ratingCount: 0,
    });
    expect(garden).toMatchObject({
      category: "gardening",
      serviceTitle: "Garden rescue",
      priceCents: 3500,
      serviceRadiusKm: 8,
      ratingAvg: 0,
      ratingCount: 0,
    });
    expect(garden.availability.weekend.enabled).toBe(false);
    expect(cleaning.id).toMatch(UUID_PATTERN);
    expect(garden.id).toMatch(UUID_PATTERN);
    expect(cleaning.id).not.toBe(garden.id);
    expect(cleaning.workPhotoPath).toMatch(
      new RegExp(`^providers/${tester.uid}/work/[0-9a-f-]+\\.webp$`),
    );
    expect(garden.workPhotoPath).not.toBe(cleaning.workPhotoPath);

    const raw = await getAdminDb()
      .collection("providers")
      .doc(tester.uid)
      .get();
    expect(raw.data()?.serviceTitle).toBeUndefined();
    expect(raw.data()?.ratingSum).toBeUndefined();
    expect(raw.data()?.revision).toBe(1);
    expect(raw.data()?.services).toHaveLength(2);

    const own = await getOwnProfile(
      new Request("http://localhost:3000/api/provider/profile", {
        headers: tester.headers,
      }),
    );
    expect(own.status).toBe(200);
    const ownBody = (await own.json()) as {
      profile: OwnProviderProfile;
    };
    expect(ownBody.profile.services).toHaveLength(2);
    expect(ownBody.profile.contactEmail).toBe("maya@example.com");

    const publicResponse = await getPublicProvider(
      new Request(`http://localhost:3000/api/providers/${tester.uid}`),
      { params: Promise.resolve({ id: tester.uid }) },
    );
    expect(publicResponse.status).toBe(200);
    const publicBody = (await publicResponse.json()) as {
      provider: {
        uid: string;
        displayName: string;
        services: Array<Record<string, unknown>>;
      };
      reviews: unknown[];
    };
    expect(publicBody.reviews).toEqual([]);
    expect(publicBody.provider).toMatchObject({
      uid: tester.uid,
      displayName: "Maya Rivera",
    });
    expect(publicBody.provider.services).toHaveLength(2);
    expect(publicBody.provider.services[0]).toMatchObject({
      providerId: tester.uid,
      serviceId: cleaning.id,
      serviceTitle: "Home cleaning",
      priceCents: 5500,
      ratingAvg: 0,
      ratingCount: 0,
    });
    expect(publicBody.provider.services[1]).toMatchObject({
      providerId: tester.uid,
      serviceId: garden.id,
      serviceTitle: "Garden rescue",
      priceCents: 3500,
    });
    expect(String(publicBody.provider.services[0].workPhotoUrl)).toMatch(
      /^\/api\/images\/providers\/.+\/work\/.+\.webp$/,
    );
    const rawPublic = JSON.stringify(publicBody);
    expect(rawPublic).not.toContain("maya@example.com");
    expect(rawPublic).not.toContain("serviceLocation");
    expect(rawPublic).not.toContain("contactEmail");
    expect(rawPublic).not.toContain("123 King St W");
    expect(rawPublic).not.toContain("43.6487");
  });

  it("saves, returns, hides publicly, and clears an optional provider contact phone", async () => {
    const tester = await signUpTestUser();
    const created = await createProvider(tester, {
      ...profile,
      contactPhone: " +1 (416) 555-0199 ",
    });
    expect(created.contactPhone).toBe("+1 (416) 555-0199");
    expect(
      (await getAdminDb().collection("providers").doc(tester.uid).get()).data()
        ?.contactPhone,
    ).toBe("+1 (416) 555-0199");

    const own = await getOwnProfile(
      new Request("http://localhost:3000/api/provider/profile", {
        headers: tester.headers,
      }),
    );
    expect(((await own.json()) as { profile: OwnProviderProfile }).profile.contactPhone).toBe(
      "+1 (416) 555-0199",
    );

    const publicResponse = await getPublicProvider(
      new Request(`http://localhost:3000/api/providers/${tester.uid}`),
      { params: Promise.resolve({ id: tester.uid }) },
    );
    expect(publicResponse.status).toBe(200);
    const rawPublic = JSON.stringify(await publicResponse.json());
    expect(rawPublic).not.toContain("+1 (416) 555-0199");
    expect(rawPublic).not.toContain("contactPhone");

    const cleared = await createProvider(tester, editable(created));
    expect(cleared.contactPhone).toBeUndefined();
    expect(
      (await getAdminDb().collection("providers").doc(tester.uid).get()).data()
        ?.contactPhone,
    ).toBeUndefined();
  });

  it("serves each uploaded service image through the whitelist proxy and rejects other paths", async () => {
    const tester = await signUpTestUser();
    const created = await createProvider(tester);
    for (const service of created.services) {
      const path = service.workPhotoPath.split("/");
      const response = await getImage(
        new Request(`http://localhost:3000/api/images/${service.workPhotoPath}`),
        { params: Promise.resolve({ path }) },
      );
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toBe("image/webp");
      expect(
        detectImageType(new Uint8Array(await response.arrayBuffer())),
      ).toBe("image/webp");
    }

    for (const parts of [
      ["..", "firebase.json"],
      ["providers", tester.uid, "other", "fake.png"],
      ["reviews", "not-a-booking", "x.png"],
      ["providers", tester.uid, "work", "missing.png"],
    ]) {
      const denied = await getImage(
        new Request(`http://localhost:3000/api/images/${parts.join("/")}`),
        { params: Promise.resolve({ path: parts }) },
      );
      expect(denied.status).toBe(404);
    }
  });

  it("edits one service while preserving its rating and photo, then deletes the replaced photo", async () => {
    const tester = await signUpTestUser();
    const created = await createProvider(tester);
    const [cleaning, garden] = created.services;
    const ref = getAdminDb().collection("providers").doc(tester.uid);
    const raw = (await ref.get()).data()!;
    await ref.update({
      services: raw.services.map((service: { id: string }) =>
        service.id === cleaning.id
          ? { ...service, ratingSum: 9, ratingCount: 2, ratingAvg: 4.5 }
          : service,
      ),
    });

    const updatedResponse = await putProfile(
      tester,
      editable(created, { [cleaning.id]: { serviceTitle: "Gentle home cleaning" } }),
      {},
    );
    expect(updatedResponse.status).toBe(200);
    const updated = (
      (await updatedResponse.json()) as { profile: OwnProviderProfile }
    ).profile;
    expect(updated.revision).toBe(2);
    expect(updated.services).toHaveLength(2);
    expect(updated.services[0]).toMatchObject({
      id: cleaning.id,
      serviceTitle: "Gentle home cleaning",
      workPhotoPath: cleaning.workPhotoPath,
      ratingSum: 9,
      ratingCount: 2,
      ratingAvg: 4.5,
    });
    expect(updated.services[1]).toMatchObject({
      id: garden.id,
      workPhotoPath: garden.workPhotoPath,
      ratingSum: 0,
    });

    const replacement = await putProfile(
      tester,
      editable(updated),
      { [cleaning.id]: tinyPngFile("replacement.png") },
    );
    expect(replacement.status).toBe(200);
    const replaced = (
      (await replacement.json()) as { profile: OwnProviderProfile }
    ).profile;
    const replacedCleaning = replaced.services.find(
      (service) => service.id === cleaning.id,
    )!;
    expect(replacedCleaning.workPhotoPath).not.toBe(cleaning.workPhotoPath);
    expect(await readImage(cleaning.workPhotoPath)).toBeNull();
    expect(await readImage(replacedCleaning.workPhotoPath)).not.toBeNull();
    expect(replacedCleaning.ratingCount).toBe(2);
    expect(await readImage(garden.workPhotoPath)).not.toBeNull();
  });

  it("removes a service with its photo while keeping the remaining service's rating and photo", async () => {
    const tester = await signUpTestUser();
    const created = await createProvider(tester);
    const [cleaning, garden] = created.services;
    const ref = getAdminDb().collection("providers").doc(tester.uid);
    const raw = (await ref.get()).data()!;
    await ref.update({
      services: raw.services.map(
        (service: { id: string; ratingSum: number; ratingCount: number; ratingAvg: number }) =>
          service.id === cleaning.id
            ? { ...service, ratingSum: 9, ratingCount: 2, ratingAvg: 4.5 }
            : { ...service, ratingSum: 4, ratingCount: 1, ratingAvg: 4 },
      ),
    });

    const payload = editable(created);
    payload.services = payload.services.filter(
      (service) => service.id === cleaning.id,
    );
    const response = await putProfile(tester, payload, {});
    expect(response.status).toBe(200);
    const result = (
      (await response.json()) as { profile: OwnProviderProfile }
    ).profile;
    expect(result.revision).toBe(2);
    expect(result.services).toHaveLength(1);
    expect(result.services[0]).toMatchObject({
      id: cleaning.id,
      workPhotoPath: cleaning.workPhotoPath,
      ratingSum: 9,
      ratingCount: 2,
      ratingAvg: 4.5,
    });
    expect(await readImage(garden.workPhotoPath)).toBeNull();
    expect(await readImage(cleaning.workPhotoPath)).not.toBeNull();
  });

  it("accepts a newly added service, mints its ID, rejects stale revisions/unknown IDs, and cleans up rejected uploads", async () => {
    const tester = await signUpTestUser();
    const single: DraftProfile = {
      ...profile,
      services: [cleaningService],
    };
    const created = await createProvider(tester, single);
    const cleaning = created.services[0];
    const gardenDraft = { ...gardenService, clientKey: "draft-extra" };
    const nextPayload = editable(created);
    nextPayload.services.push(gardenDraft);

    const addedResponse = await putProfile(tester, nextPayload, {
      "draft-extra": tinyPngFile("garden.png"),
    });
    expect(addedResponse.status).toBe(200);
    const added = (
      (await addedResponse.json()) as { profile: OwnProviderProfile }
    ).profile;
    expect(added.revision).toBe(2);
    expect(added.services).toHaveLength(2);
    expect(added.services[0].id).toBe(cleaning.id);
    const garden = added.services.find(
      (service) => service.serviceTitle === "Garden rescue",
    )!;
    expect(garden.id).toMatch(UUID_PATTERN);
    expect(garden.id).not.toBe("draft-extra");
    expect(garden.workPhotoPath).toMatch(
      new RegExp(`^providers/${tester.uid}/work/[0-9a-f-]+\\.webp$`),
    );

    const staleRevision = await putProfile(
      tester,
      { ...editable(created) },
      {},
    );
    expect(staleRevision.status).toBe(409);
    expect(await staleRevision.json()).toEqual({
      error: { code: "PROFILE_CONFLICT" },
    });

    const unknownId = await putProfile(
      tester,
      {
        ...editable(added),
        services: [
          {
            ...cleaningService,
            clientKey: "draft-unknown",
            id: "a-service-that-does-not-exist",
          },
        ],
      },
      {},
    );
    expect(unknownId.status).toBe(409);
    expect(await unknownId.json()).toEqual({
      error: { code: "PROFILE_CONFLICT" },
    });

    const filesBefore = await imagePathsFor(tester.uid);
    const cleanupPayload = editable(created);
    cleanupPayload.services.push({
      ...gardenService,
      clientKey: "draft-cleanup",
    });
    const conflict = await putProfile(tester, cleanupPayload, {
      "draft-cleanup": tinyPngFile("cleanup.png"),
    });
    expect(conflict.status).toBe(409);
    expect(await conflict.json()).toEqual({
      error: { code: "PROFILE_CONFLICT" },
    });
    expect(await imagePathsFor(tester.uid)).toEqual(filesBefore);
  });

  it("rejects a non-image renamed as png and records an unknown geocode as a field error without saving photos", async () => {
    const tester = await signUpTestUser();
    const fake = new File(["not really an image"], "fake.png", {
      type: "image/png",
    });
    const invalidImage = await putProfile(tester, profile, {
      "draft-cleaning": tinyPngFile(),
      "draft-garden": fake,
    });
    expect(invalidImage.status).toBe(400);
    expect(await invalidImage.json()).toEqual({
      error: { code: "INVALID_IMAGE", field: "services.1.photo" },
    });

    const unknownAddress = await putProfile(
      tester,
      { ...profile, serviceAddress: "Nowhere At All Avenue" },
    );
    expect(unknownAddress.status).toBe(400);
    expect(await unknownAddress.json()).toEqual({
      error: { code: "ADDRESS_NOT_FOUND", field: "serviceAddress" },
    });
    expect(await imagePathsFor(tester.uid)).toEqual([]);
  });
});
