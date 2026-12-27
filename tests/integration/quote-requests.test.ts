import { beforeEach, describe, expect, it } from "vitest";
import { GET as getQuoteRequests, POST as postQuoteRequest } from "@/app/api/quote-requests/route";
import { PATCH as patchQuoteRequest } from "@/app/api/quote-requests/[id]/route";
import { POST as postQuote } from "@/app/api/quote-requests/[id]/quotes/route";
import { GET as getQuotePhoto } from "@/app/api/quote-requests/[id]/photo/route";
import { getAdminDb } from "@/lib/server/firebase-admin";
import type { QuoteRequestView } from "@/lib/server/quote-requests";
import { resetEmulator, signUpTestUser, type TestUser } from "./helpers";
import { seedProviderRecord } from "./test-data";
import { tinyPngFile } from "../fixtures/tiny-png";

const baseUrl = "http://localhost:3000";
const baseRequest = {
  title: "Help moving a sofa",
  description: "Please move one sofa up two flights of stairs.",
  budgetCents: 12550,
  bookerName: "Alex Booker",
  email: "alex@example.com",
  phone: "+1 (416) 555-0100",
  address: "M5V 2T6",
  doorNumber: "Unit 7",
  note: "Ring the bell.",
  availability: {
    weekday: { enabled: true, start: "09:00", end: "17:00" },
    weekend: { enabled: true, start: "10:00", end: "16:00" },
  },
};

async function createRequest(user: TestUser, withPhoto = false): Promise<QuoteRequestView> {
  if (!withPhoto) {
    const response = await postQuoteRequest(
      new Request(`${baseUrl}/api/quote-requests`, {
        method: "POST",
        headers: user.headers,
        body: JSON.stringify(baseRequest),
      }),
    );
    expect(response.status).toBe(201);
    return ((await response.json()) as { request: QuoteRequestView }).request;
  }
  const form = new FormData();
  form.set("request", JSON.stringify(baseRequest));
  form.set("photo", tinyPngFile());
  const response = await postQuoteRequest(
    new Request(`${baseUrl}/api/quote-requests`, {
      method: "POST",
      headers: { authorization: user.headers.authorization },
      body: form,
    }),
  );
  expect(response.status).toBe(201);
  return ((await response.json()) as { request: QuoteRequestView }).request;
}

function list(user: TestUser, scope: "mine" | "nearby"): Promise<Response> {
  return getQuoteRequests(
    new Request(`${baseUrl}/api/quote-requests?scope=${scope}`, {
      headers: user.headers,
    }),
  );
}

function sendQuote(user: TestUser, requestId: string, amountCents: number, message = "I can help."): Promise<Response> {
  return postQuote(
    new Request(`${baseUrl}/api/quote-requests/${requestId}/quotes`, {
      method: "POST",
      headers: user.headers,
      body: JSON.stringify({ amountCents, message }),
    }),
    { params: Promise.resolve({ id: requestId }) },
  );
}

function patch(user: TestUser, requestId: string, body: Record<string, unknown>): Promise<Response> {
  return patchQuoteRequest(
    new Request(`${baseUrl}/api/quote-requests/${requestId}`, {
      method: "PATCH",
      headers: user.headers,
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id: requestId }) },
  );
}

function photo(user: TestUser | null, requestId: string): Promise<Response> {
  return getQuotePhoto(
    new Request(`${baseUrl}/api/quote-requests/${requestId}/photo`, user ? { headers: user.headers } : undefined),
    { params: Promise.resolve({ id: requestId }) },
  );
}

describe("nearby quote requests", () => {
  beforeEach(async () => {
    await resetEmulator();
  });

  it("accepts a request without the optional phone and door number", async () => {
    const booker = await signUpTestUser("No Contact Details");
    const { phone: _phone, doorNumber: _doorNumber, ...withoutOptional } = baseRequest;
    void _phone;
    void _doorNumber;
    const response = await postQuoteRequest(
      new Request(`${baseUrl}/api/quote-requests`, {
        method: "POST",
        headers: booker.headers,
        body: JSON.stringify(withoutOptional),
      }),
    );
    expect(response.status).toBe(201);
    const { request } = (await response.json()) as { request: QuoteRequestView };
    expect(request.contact?.phone).toBeUndefined();
    expect(request.contact?.doorNumber).toBeUndefined();
  });

  it("publishes a photo request for its owner and protects its photo", async () => {
    const booker = await signUpTestUser("Alex Booker");
    const near = await signUpTestUser("Near Provider");
    const far = await signUpTestUser("Far Provider");
    await seedProviderRecord(near.uid, {
      services: [{ id: "a", serviceRadiusKm: 1 }, { id: "b", serviceRadiusKm: 2 }],
    });
    await seedProviderRecord(far.uid, {
      services: [{ id: "a", serviceRadiusKm: 1 }],
    });

    const created = await createRequest(booker, true);
    expect(created).toMatchObject({
      title: baseRequest.title,
      budgetCents: 12550,
      currency: "CAD",
      hasPhoto: true,
      status: "open",
      isOwner: true,
      serviceArea: "Toronto, ON, Canada",
    });
    const stored = await getAdminDb().collection("quoteRequests").doc(created.id).get();
    expect(stored.data()).toMatchObject({ status: "open", budgetCents: 12550 });
    expect((await photo(booker, created.id)).status).toBe(200);
    expect((await photo(near, created.id)).status).toBe(200);
    expect((await photo(far, created.id)).status).toBe(404);
    expect((await photo(null, created.id)).status).toBe(401);

    const own = (await (await list(booker, "mine")).json()) as { requests: QuoteRequestView[] };
    expect(own.requests).toHaveLength(1);
    expect(own.requests[0].contact?.email).toBe("alex@example.com");
  });

  it("lists only open requests reachable by the provider's largest service radius", async () => {
    const booker = await signUpTestUser("Alex Booker");
    const near = await signUpTestUser("Near Provider");
    const far = await signUpTestUser("Far Provider");
    const plain = await signUpTestUser("No Provider");
    await seedProviderRecord(near.uid, {
      services: [{ id: "a", serviceRadiusKm: 1 }, { id: "b", serviceRadiusKm: 2 }],
    });
    await seedProviderRecord(far.uid, {
      services: [{ id: "a", serviceRadiusKm: 1 }],
    });
    const created = await createRequest(booker);
    const nearby = (await (await list(near, "nearby")).json()) as {
      maxServiceRadiusKm: number;
      requests: QuoteRequestView[];
    };
    expect(nearby.maxServiceRadiusKm).toBe(2);
    expect(nearby.requests).toHaveLength(1);
    expect(nearby.requests[0]).toMatchObject({ id: created.id, status: "open", contact: null });
    expect(nearby.requests[0].serviceArea).toBe("Toronto, ON, Canada");
    expect(JSON.stringify(nearby.requests[0])).not.toContain("alex@example.com");
    expect(JSON.stringify(nearby.requests[0])).not.toContain("Unit 7");
    expect(((await (await list(far, "nearby")).json()) as { requests: unknown[] }).requests).toHaveLength(0);
    expect(((await (await list(plain, "nearby")).json()) as { requests: unknown[] }).requests).toHaveLength(0);
  });

  it("accepts one updateable quote per eligible provider and rejects other roles", async () => {
    const booker = await signUpTestUser("Alex Booker");
    const provider = await signUpTestUser("Near Provider");
    const far = await signUpTestUser("Far Provider");
    await seedProviderRecord(provider.uid, { services: [{ id: "a", serviceRadiusKm: 2 }] });
    await seedProviderRecord(far.uid, { services: [{ id: "a", serviceRadiusKm: 1 }] });
    const created = await createRequest(booker);
    expect((await sendQuote(provider, created.id, 12000)).status).toBe(201);
    expect((await sendQuote(provider, created.id, 11500, "Updated offer")).status).toBe(201);
    expect((await sendQuote(far, created.id, 11000)).status).toBe(403);
    expect((await sendQuote(booker, created.id, 11000)).status).toBe(403);
    const quoteDocs = await getAdminDb().collection("quoteRequests").doc(created.id).collection("quotes").get();
    expect(quoteDocs.size).toBe(1);
    expect(quoteDocs.docs[0].data()).toMatchObject({ providerId: provider.uid, amountCents: 11500, message: "Updated offer" });
    const own = (await (await list(booker, "mine")).json()) as { requests: QuoteRequestView[] };
    expect(own.requests[0].quotes).toHaveLength(1);
    expect(own.requests[0].quotes?.[0]).toMatchObject({ amountCents: 11500, status: "submitted", providerContact: null });
  });

  it("lets only the owner select one quote, then exchanges contacts and locks further quotes", async () => {
    const booker = await signUpTestUser("Alex Booker");
    const provider = await signUpTestUser("Near Provider");
    const other = await signUpTestUser("Other Provider");
    const stranger = await signUpTestUser("Stranger");
    await seedProviderRecord(provider.uid, { displayName: "Near Provider", services: [{ id: "a", serviceRadiusKm: 2 }] });
    await seedProviderRecord(other.uid, { displayName: "Other Provider", services: [{ id: "a", serviceRadiusKm: 2 }] });
    const created = await createRequest(booker);
    await sendQuote(provider, created.id, 12000);
    await sendQuote(other, created.id, 12500);
    const denied = await patch(stranger, created.id, { action: "selectQuote", quoteId: provider.uid });
    expect(denied.status).toBe(404);
    expect((await patch(booker, created.id, { action: "selectQuote", quoteId: other.uid })).status).toBe(200);
    const own = (await (await list(booker, "mine")).json()) as { requests: QuoteRequestView[] };
    expect(own.requests[0]).toMatchObject({ status: "awarded", selectedQuoteId: other.uid });
    expect(own.requests[0].quotes?.find((quote) => quote.providerId === other.uid)).toMatchObject({
      status: "selected",
      providerContact: { email: `${other.uid}@example.com` },
    });
    expect(own.requests[0].quotes?.find((quote) => quote.providerId === provider.uid)?.status).toBe("not_selected");
    expect((await sendQuote(provider, created.id, 11000)).status).toBe(409);
    expect((await patch(booker, created.id, { action: "close" })).status).toBe(409);
    const nearbyOther = (await (await list(other, "nearby")).json()) as { requests: QuoteRequestView[] };
    expect(nearbyOther.requests[0].contact?.email).toBe("alex@example.com");
    const nearbyA = (await (await list(provider, "nearby")).json()) as { requests: QuoteRequestView[] };
    expect(nearbyA.requests).toHaveLength(0);
  });

  it("closes a request so providers can no longer quote or see it", async () => {
    const booker = await signUpTestUser("Alex Booker");
    const provider = await signUpTestUser("Near Provider");
    await seedProviderRecord(provider.uid, { services: [{ id: "a", serviceRadiusKm: 2 }] });
    const created = await createRequest(booker);
    expect((await patch(booker, created.id, { action: "close" })).status).toBe(200);
    expect((await sendQuote(provider, created.id, 9000)).status).toBe(409);
    expect(((await (await list(provider, "nearby")).json()) as { requests: unknown[] }).requests).toHaveLength(0);
    const own = (await (await list(booker, "mine")).json()) as { requests: QuoteRequestView[] };
    expect(own.requests[0].status).toBe("closed");
  });
});
