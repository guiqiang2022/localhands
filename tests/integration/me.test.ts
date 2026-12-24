import { beforeEach, describe, expect, it } from "vitest";
import { GET, PATCH } from "@/app/api/me/route";
import { getAdminDb } from "@/lib/server/firebase-admin";
import { resetEmulator, signUpTestUser } from "./helpers";

const url = "http://localhost:3000/api/me";

describe("/api/me", () => {
  beforeEach(async () => {
    await resetEmulator();
  });

  it("rejects a request without a bearer token using the error envelope", async () => {
    const response = await GET(new Request(url));
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({
      error: { code: "UNAUTHENTICATED" },
    });
  });

  it("rejects an invalid bearer token", async () => {
    const response = await GET(
      new Request(url, { headers: { authorization: "Bearer not-a-token" } }),
    );
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({
      error: { code: "UNAUTHENTICATED" },
    });
  });

  it("creates the user doc on first call and is idempotent", async () => {
    const tester = await signUpTestUser("Alex Tester");

    const first = await GET(new Request(url, { headers: tester.headers }));
    expect(first.status).toBe(200);
    const firstBody = (await first.json()) as {
      user: Record<string, unknown>;
      isProvider: boolean;
    };
    expect(firstBody.isProvider).toBe(false);
    expect(firstBody.user).toMatchObject({
      uid: tester.uid,
      displayName: "Alex Tester",
      email: tester.email,
      locale: "en",
    });
    expect(typeof firstBody.user.createdAt).toBe("string");

    const second = await GET(new Request(url, { headers: tester.headers }));
    const secondBody = (await second.json()) as typeof firstBody;
    expect(secondBody.user.createdAt).toBe(firstBody.user.createdAt);

    const patched = await PATCH(
      new Request(url, {
        method: "PATCH",
        headers: tester.headers,
        body: JSON.stringify({ locale: "zh" }),
      }),
    );
    expect(patched.status).toBe(200);
    expect(
      ((await patched.json()) as { user: { locale: string } }).user.locale,
    ).toBe("zh");

    const third = await GET(new Request(url, { headers: tester.headers }));
    expect(
      ((await third.json()) as { user: { locale: string } }).user.locale,
    ).toBe("zh");
  });

  it("rejects invalid locale input with a field", async () => {
    const tester = await signUpTestUser();
    await GET(new Request(url, { headers: tester.headers }));
    const response = await PATCH(
      new Request(url, {
        method: "PATCH",
        headers: tester.headers,
        body: JSON.stringify({ locale: "fr" }),
      }),
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: { code: "INVALID_INPUT", field: "locale" },
    });
  });

  it("rejects malformed JSON with INVALID_INPUT", async () => {
    const tester = await signUpTestUser();
    const response = await PATCH(
      new Request(url, {
        method: "PATCH",
        headers: tester.headers,
        body: "{not json",
      }),
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: { code: "INVALID_INPUT" },
    });
  });

  it("propagates a locale change to the provider record used for booking email", async () => {
    const tester = await signUpTestUser();
    await GET(new Request(url, { headers: tester.headers }));
    await getAdminDb().collection("providers").doc(tester.uid).set({
      uid: tester.uid,
      locale: "en",
    });

    const response = await PATCH(
      new Request(url, {
        method: "PATCH",
        headers: tester.headers,
        body: JSON.stringify({ locale: "zh" }),
      }),
    );
    expect(response.status).toBe(200);
    const provider = await getAdminDb()
      .collection("providers")
      .doc(tester.uid)
      .get();
    expect(provider.data()?.locale).toBe("zh");
  });
});
