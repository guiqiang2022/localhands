import { beforeEach, describe, expect, it } from "vitest";
import { GET as getOwnProfile, PUT as putOwnProfile } from "@/app/api/provider/profile/route";
import { GET as getPublicProvider } from "@/app/api/providers/[id]/route";
import { GET as getImage } from "@/app/api/images/[...path]/route";
import { getAdminDb, getAdminStorage } from "@/lib/server/firebase-admin";
import { readImage } from "@/lib/server/storage";
import { tinyPngBytes, tinyPngFile } from "../fixtures/tiny-png";
import { resetEmulator, signUpTestUser, type TestUser } from "./helpers";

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

function putProfile(
  tester: TestUser,
  data: Record<string, unknown> = profile,
  file?: File | null,
): Promise<Response> {
  const form = new FormData();
  form.set("profile", JSON.stringify(data));
  if (file) form.set("photo", file);
  return putOwnProfile(
    new Request("http://localhost:3000/api/provider/profile", {
      method: "PUT",
      headers: { authorization: tester.headers.authorization },
      body: form,
    }),
  );
}

async function createProvider(tester: TestUser): Promise<{
  body: Record<string, unknown>;
  providerPath: string;
}> {
  const response = await putProfile(tester, profile, tinyPngFile());
  expect(response.status).toBe(200);
  const body = (await response.json()) as {
    profile: Record<string, unknown>;
  };
  const providerPath = String(body.profile.workPhotoPath);
  return { body: body.profile, providerPath };
}

describe("provider onboarding API", () => {
  beforeEach(async () => {
    await resetEmulator();
  });

  it("requires auth and rejects invalid profile fields with a field name", async () => {
    const anonymous = await getOwnProfile(
      new Request("http://localhost:3000/api/provider/profile"),
    );
    expect(anonymous.status).toBe(401);

    const tester = await signUpTestUser();
    const invalid = await putProfile(
      tester,
      { ...profile, priceCents: 0 },
      tinyPngFile(),
    );
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toEqual({
      error: { code: "INVALID_INPUT", field: "priceCents" },
    });
  });

  it("requires a work photo for a new provider", async () => {
    const tester = await signUpTestUser();
    const response = await putProfile(tester, profile);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: { code: "PHOTO_REQUIRED", field: "photo" },
    });
  });

  it("saves a complete profile, geocodes its address, and returns private fields only to its owner", async () => {
    const tester = await signUpTestUser();
    const { body } = await createProvider(tester);
    expect(body).toMatchObject({
      uid: tester.uid,
      displayName: "Maya Rivera",
      contactEmail: "maya@example.com",
      category: "cleaning",
      priceCents: 5500,
      currency: "CAD",
      serviceRadiusKm: 15,
      locationPrecision: "ROOFTOP",
      ratingAvg: 0,
      ratingCount: 0,
    });
    expect(body.serviceLocation).toMatchObject({
      input: "123 King St W, Toronto, ON",
      lat: 43.6487,
      lng: -79.3832,
    });

    const raw = await getAdminDb()
      .collection("providers")
      .doc(tester.uid)
      .get();
    expect(raw.data()?.workPhotoPath).toMatch(
      new RegExp(`^providers/${tester.uid}/work/[0-9a-f-]+\\.png$`),
    );

    const own = await getOwnProfile(
      new Request("http://localhost:3000/api/provider/profile", {
        headers: tester.headers,
      }),
    );
    expect(own.status).toBe(200);
    expect(await own.json()).toMatchObject({
      profile: { contactEmail: "maya@example.com" },
    });

    const publicResponse = await getPublicProvider(
      new Request(`http://localhost:3000/api/providers/${tester.uid}`),
      { params: Promise.resolve({ id: tester.uid }) },
    );
    expect(publicResponse.status).toBe(200);
    const publicBody = (await publicResponse.json()) as {
      provider: Record<string, unknown>;
      reviews: unknown[];
    };
    expect(publicBody.reviews).toEqual([]);
    expect(publicBody.provider).toMatchObject({
      uid: tester.uid,
      displayName: "Maya Rivera",
      serviceTitle: "Home cleaning",
      priceCents: 5500,
      ratingAvg: 0,
      ratingCount: 0,
    });
    expect(String(publicBody.provider.workPhotoUrl)).toMatch(
      /^\/api\/images\/providers\/.+\/work\/.+\.png$/,
    );
    const rawPublic = JSON.stringify(publicBody);
    expect(rawPublic).not.toContain("maya@example.com");
    expect(rawPublic).not.toContain("serviceLocation");
    expect(rawPublic).not.toContain("contactEmail");
    expect(rawPublic).not.toContain("123 King St W");
    expect(rawPublic).not.toContain("43.6487");
  });

  it("serves the uploaded image through the whitelist proxy and rejects other paths", async () => {
    const tester = await signUpTestUser();
    const { providerPath } = await createProvider(tester);
    const path = providerPath.split("/");
    const response = await getImage(
      new Request(`http://localhost:3000/api/images/${providerPath}`),
      { params: Promise.resolve({ path }) },
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(
      Buffer.from(await response.arrayBuffer()).subarray(0, 8),
    ).toEqual(tinyPngBytes().subarray(0, 8));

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

  it("keeps the old photo when omitted on update and deletes it after replacement", async () => {
    const tester = await signUpTestUser();
    const { providerPath } = await createProvider(tester);
    const ref = getAdminDb().collection("providers").doc(tester.uid);
    await ref.update({ ratingSum: 9, ratingCount: 2, ratingAvg: 4.5 });

    const updateWithoutPhoto = await putProfile(tester, {
      ...profile,
      serviceTitle: "Gentle home cleaning",
    });
    expect(updateWithoutPhoto.status).toBe(200);
    const updated = (await updateWithoutPhoto.json()) as {
      profile: Record<string, unknown>;
    };
    expect(updated.profile.workPhotoPath).toBe(providerPath);
    expect(updated.profile).toMatchObject({
      serviceTitle: "Gentle home cleaning",
      ratingSum: 9,
      ratingCount: 2,
      ratingAvg: 4.5,
    });

    const replacement = await putProfile(
      tester,
      profile,
      tinyPngFile("second.png"),
    );
    expect(replacement.status).toBe(200);
    const replaced = (await replacement.json()) as {
      profile: Record<string, unknown>;
    };
    expect(replaced.profile.workPhotoPath).not.toBe(providerPath);
    expect(await readImage(providerPath)).toBeNull();
    expect(replaced.profile.ratingCount).toBe(2);
  });

  it("rejects a non-image renamed as png and records an unknown geocode as a field error", async () => {
    const tester = await signUpTestUser();
    const fake = new File(["not really an image"], "fake.png", {
      type: "image/png",
    });
    const invalidImage = await putProfile(tester, profile, fake);
    expect(invalidImage.status).toBe(400);
    expect(await invalidImage.json()).toEqual({
      error: { code: "INVALID_IMAGE", field: "photo" },
    });

    const unknownAddress = await putProfile(
      tester,
      { ...profile, serviceAddress: "Nowhere At All Avenue" },
      tinyPngFile(),
    );
    expect(unknownAddress.status).toBe(400);
    expect(await unknownAddress.json()).toEqual({
      error: { code: "ADDRESS_NOT_FOUND", field: "serviceAddress" },
    });

    const [exists] = await getAdminStorage()
      .bucket()
      .file(`providers/${tester.uid}/work/never-written.png`)
      .exists();
    expect(exists).toBe(false);
  });
});
