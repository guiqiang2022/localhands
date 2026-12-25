import { beforeEach, describe, expect, it } from "vitest";
import { PUT as putOwnProfile } from "@/app/api/provider/profile/route";
import { GET as getMe } from "@/app/api/me/route";
import {
  GET as listMyBookings,
  POST as postBooking,
} from "@/app/api/bookings/route";
import { getAdminDb, getAdminStorage } from "@/lib/server/firebase-admin";
import { tinyPngFile } from "../fixtures/tiny-png";
import {
  resetEmulator,
  signInAnonymousTestUser,
  signUpTestUser,
} from "./helpers";
import { nextWeekday, seedProviderRecord } from "./test-data";

function profilePayload(displayName: string) {
  return {
    revision: null,
    displayName,
    contactEmail: "provider@example.com",
    serviceAddress: "123 King St W, Toronto, ON",
    services: [
      {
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
      },
    ],
  };
}

function putProfile(
  authorization: string,
  displayName: string,
): Promise<Response> {
  const form = new FormData();
  form.set("profile", JSON.stringify(profilePayload(displayName)));
  form.set("photo:draft-main", tinyPngFile("work.png"));
  return putOwnProfile(
    new Request("http://localhost:3000/api/provider/profile", {
      method: "PUT",
      headers: { authorization },
      body: form,
    }),
  );
}

describe("anonymous authentication boundaries", () => {
  beforeEach(async () => {
    await resetEmulator();
  });

  it("rejects an anonymous token publishing a provider profile without writing data or images", async () => {
    const anonymous = await signInAnonymousTestUser();
    const response = await putProfile(
      anonymous.headers.authorization,
      "Anonymous Provider",
    );
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: { code: "RELOGIN_REQUIRED" },
    });
    const provider = await getAdminDb()
      .collection("providers")
      .doc(anonymous.uid)
      .get();
    expect(provider.exists).toBe(false);
    const [files] = await getAdminStorage()
      .bucket()
      .getFiles({ prefix: `providers/${anonymous.uid}/` });
    expect(files).toEqual([]);
  });

  it("still lets a non-anonymous email user publish a provider profile", async () => {
    const provider = await signUpTestUser("Email Provider");
    const response = await putProfile(
      provider.headers.authorization,
      "Email Provider",
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      profile: { uid: string; displayName: string };
    };
    expect(body.profile.uid).toBe(provider.uid);
    expect(body.profile.displayName).toBe("Email Provider");
  });

  it("keeps anonymous accounts able to browse identity, create bookings, and list their own bookings", async () => {
    const anonymous = await signInAnonymousTestUser();
    const me = await getMe(
      new Request("http://localhost:3000/api/me", {
        headers: anonymous.headers,
      }),
    );
    expect(me.status).toBe(200);
    expect(await me.json()).toMatchObject({
      user: { uid: anonymous.uid, email: null },
      isProvider: false,
    });

    await seedProviderRecord("provider-anon-booking");
    const date = nextWeekday();
    const response = await postBooking(
      new Request("http://localhost:3000/api/bookings", {
        method: "POST",
        headers: anonymous.headers,
        body: JSON.stringify({
          providerId: "provider-anon-booking",
          serviceId: "svc-main",
          date,
          period: "morning",
          bookerName: "Guest Booker",
          email: "guest@example.com",
          phone: "+1 (416) 555-0100",
          address: "123 King St W, Toronto, ON",
          doorNumber: "Unit 7",
        }),
      }),
    );
    expect(response.status).toBe(201);
    const { bookingId } = (await response.json()) as { bookingId: string };
    expect(bookingId).toBeTruthy();

    const listed = await listMyBookings(
      new Request("http://localhost:3000/api/bookings?role=booker", {
        headers: anonymous.headers,
      }),
    );
    expect(listed.status).toBe(200);
    const body = (await listed.json()) as {
      bookings: Array<{ id: string; bookerId: string }>;
    };
    expect(body.bookings).toMatchObject([
      { id: bookingId, bookerId: anonymous.uid },
    ]);
  });
});
