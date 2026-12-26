import { describe, expect, it } from "vitest";
import { detectImageType } from "@/lib/domain/image";
import {
  escapeHtml,
  moneyToCents,
  validateBookingInput,
  validateProviderInput,
  validateReviewInput,
} from "@/lib/domain/validation";

const service = {
  clientKey: "draft-1",
  category: "cleaning",
  serviceTitle: "Home cleaning",
  description: "A careful clean for busy neighbours.",
  priceCents: 5500,
  serviceRadiusKm: 15,
  availability: {
    weekday: { enabled: true, start: "09:00", end: "17:00" },
    weekend: { enabled: false, start: "10:00", end: "16:00" },
  },
};

const provider = {
  revision: null,
  displayName: "  Maya Rivera  ",
  contactEmail: "  Maya@Example.com ",
  serviceAddress: "123 King St W, Toronto, ON",
  services: [service],
};

function withService(patch: Record<string, unknown>) {
  return { ...provider, services: [{ ...service, ...patch }] };
}

describe("money and text helpers", () => {
  it("converts strict decimal money strings to integer cents", () => {
    expect(moneyToCents("12.34")).toBe(1234);
    expect(moneyToCents("12.3")).toBe(1230);
    expect(moneyToCents("12")).toBe(1200);
    expect(moneyToCents(" 0.99 ")).toBe(99);
    expect(moneyToCents("12.345")).toBeNull();
    expect(moneyToCents("-1")).toBeNull();
    expect(moneyToCents("1,000")).toBeNull();
    expect(moneyToCents("abc")).toBeNull();
    expect(moneyToCents("")).toBeNull();
  });

  it("escapes all characters that can break out of an HTML template", () => {
    expect(escapeHtml(`<script>alert("x") & 'y'</script>`)).toBe(
      "&lt;script&gt;alert(&quot;x&quot;) &amp; &#39;y&#39;&lt;/script&gt;",
    );
  });
});

describe("provider validation", () => {
  it("trims and accepts a complete profile with services", () => {
    const parsed = validateProviderInput({
      ...provider,
      services: [
        service,
        {
          ...service,
          clientKey: "draft-2",
          category: "gardening",
          serviceTitle: "Garden rescue",
          priceCents: 3500,
        },
      ],
    });
    expect(parsed.displayName).toBe("Maya Rivera");
    expect(parsed.contactEmail).toBe("Maya@Example.com");
    expect(parsed.serviceAddress).toBe("123 King St W, Toronto, ON");
    expect(parsed.services).toHaveLength(2);
    expect(parsed.services[0]).toMatchObject({
      clientKey: "draft-1",
      serviceTitle: "Home cleaning",
    });
    expect(parsed.services[1]).toMatchObject({
      clientKey: "draft-2",
      category: "gardening",
      serviceTitle: "Garden rescue",
    });
  });

  it("accepts and trims an optional provider contact phone, rejecting invalid characters", () => {
    const parsed = validateProviderInput({
      ...provider,
      contactPhone: "  +1 (416) 555-0100  ",
    });
    expect(parsed.contactPhone).toBe("+1 (416) 555-0100");
    expect(
      validateProviderInput({ ...provider, contactPhone: undefined })
        .contactPhone,
    ).toBeUndefined();
    expect(() =>
      validateProviderInput({ ...provider, contactPhone: "call me" }),
    ).toThrow();
    expect(() =>
      validateProviderInput({ ...provider, contactPhone: "123" }),
    ).toThrow();
  });

  it("accepts 1 to 10 unique services and rejects an empty or oversized list", () => {
    const makeServices = (count: number) =>
      Array.from({ length: count }, (_, index) => ({
        ...service,
        clientKey: `draft-${index}`,
      }));
    expect(
      validateProviderInput({ ...provider, services: makeServices(10) })
        .services,
    ).toHaveLength(10);
    expect(() =>
      validateProviderInput({ ...provider, services: [] }),
    ).toThrow();
    expect(() =>
      validateProviderInput({ ...provider, services: makeServices(11) }),
    ).toThrow();
  });

  it("rejects duplicate draft keys and duplicate existing service IDs", () => {
    expect(() =>
      validateProviderInput({
        ...provider,
        services: [
          { ...service, clientKey: "same", id: "svc-one" },
          { ...service, clientKey: "same", id: "svc-two" },
        ],
      }),
    ).toThrow();
    expect(() =>
      validateProviderInput({
        ...provider,
        services: [
          { ...service, clientKey: "draft-one", id: "svc-same" },
          { ...service, clientKey: "draft-two", id: "svc-same" },
        ],
      }),
    ).toThrow();
  });

  it("requires a meaningful custom category only for other", () => {
    expect(() =>
      validateProviderInput(withService({ category: "other" })),
    ).toThrow();
    expect(() =>
      validateProviderInput(
        withService({ category: "other", customCategory: "  " }),
      ),
    ).toThrow();
    expect(() =>
      validateProviderInput(
        withService({ category: "other", customCategory: "x" }),
      ),
    ).toThrow();
    expect(() =>
      validateProviderInput(
        withService({ category: "other", customCategory: "x".repeat(41) }),
      ),
    ).toThrow();
    expect(
      validateProviderInput(
        withService({ category: "other", customCategory: "  Bike tuning  " }),
      ).services[0].customCategory,
    ).toBe("Bike tuning");
  });

  it("rejects invalid prices, categories, times, and ranges per service", () => {
    expect(() =>
      validateProviderInput(withService({ priceCents: 0 })),
    ).toThrow();
    expect(() =>
      validateProviderInput(withService({ priceCents: 10_000_001 })),
    ).toThrow();
    expect(() =>
      validateProviderInput(withService({ priceCents: 12.5 })),
    ).toThrow();
    expect(() =>
      validateProviderInput(withService({ category: "not-a-category" })),
    ).toThrow();
    expect(() =>
      validateProviderInput(withService({ serviceRadiusKm: 0 })),
    ).toThrow();
    expect(() =>
      validateProviderInput(withService({ serviceRadiusKm: 101 })),
    ).toThrow();
    expect(() =>
      validateProviderInput(
        withService({
          availability: {
            ...service.availability,
            weekday: { enabled: true, start: "17:00", end: "09:00" },
          },
        }),
      ),
    ).toThrow();
  });

  it("does not require valid start and end times for a disabled day", () => {
    const parsed = validateProviderInput(
      withService({
        availability: {
          weekday: { enabled: false, start: "", end: "" },
          weekend: { enabled: false, start: "18:00", end: "09:00" },
        },
      }),
    );
    expect(parsed.services[0].availability).toEqual({
      weekday: { enabled: false, start: "", end: "" },
      weekend: { enabled: false, start: "18:00", end: "09:00" },
    });
  });
});

describe("booking and review validation", () => {
  const booking = {
    providerId: "provider-uid",
    serviceId: "service-123",
    date: "2026-12-28",
    period: "morning",
    bookerName: "Alex Chen",
    email: "alex@example.com",
    phone: "+1 (416) 555-0100",
    address: "123 King St W, Toronto, ON",
    doorNumber: "Unit 7",
    note: "Please call when you arrive.",
  };

  it("accepts a complete booking and rejects bad contact fields", () => {
    expect(validateBookingInput(booking)).toMatchObject({
      doorNumber: "Unit 7",
      serviceId: "service-123",
    });
    expect(() =>
      validateBookingInput({ ...booking, email: "not-an-email" }),
    ).toThrow();
    expect(() => validateBookingInput({ ...booking, phone: "123" })).toThrow();
    expect(() =>
      validateBookingInput({ ...booking, phone: "call me" }),
    ).toThrow();
    expect(() =>
      validateBookingInput({ ...booking, doorNumber: "" }),
    ).toThrow();
    expect(() =>
      validateBookingInput({ ...booking, address: "x" }),
    ).toThrow();
    expect(() =>
      validateBookingInput({ ...booking, note: "x".repeat(501) }),
    ).toThrow();
    expect(() =>
      validateBookingInput({ ...booking, date: "2026-02-30" }),
    ).toThrow();
    expect(() =>
      validateBookingInput({ ...booking, period: "evening" }),
    ).toThrow();
  });

  it("requires a non-empty serviceId on a booking", () => {
    const withoutService: Partial<typeof booking> = { ...booking };
    delete withoutService.serviceId;
    expect(() => validateBookingInput(withoutService)).toThrow();
    expect(() => validateBookingInput({ ...booking, serviceId: "  " })).toThrow();
  });

  it("accepts rating only, rating plus comment, and one result photo", () => {
    expect(validateReviewInput({ rating: 5 })).toMatchObject({
      rating: 5,
      comment: "",
      photoPaths: [],
    });
    expect(
      validateReviewInput({ rating: 4, comment: "  Lovely work  " }).comment,
    ).toBe("Lovely work");
    expect(
      validateReviewInput({
        rating: 3,
        comment: "Good",
        photoPaths: ["reviews/b/result.png"],
        beforePhotoPath: "reviews/b/before.png",
      }).photoPaths,
    ).toHaveLength(1);
    expect(
      validateReviewInput({
        rating: 3,
        photoPaths: ["reviews/b/result.png"],
        beforePhotoPath: "reviews/b/before.png",
      }).beforePhotoPath,
    ).toBe("reviews/b/before.png");
  });

  it("rejects missing/out-of-range/non-integer ratings and too many photos", () => {
    expect(() => validateReviewInput({})).toThrow();
    expect(() => validateReviewInput({ rating: 0 })).toThrow();
    expect(() => validateReviewInput({ rating: 6 })).toThrow();
    expect(() => validateReviewInput({ rating: 3.5 })).toThrow();
    expect(() => validateReviewInput({ rating: "5" })).toThrow();
    expect(() =>
      validateReviewInput({
        rating: 5,
        photoPaths: ["a", "b"],
      }),
    ).toThrow();
    expect(() =>
      validateReviewInput({ rating: 5, comment: "x".repeat(1001) }),
    ).toThrow();
  });
});

describe("detectImageType", () => {
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]);
  const webp = new TextEncoder().encode("RIFF1234WEBPVP8 ");

  it("recognizes only png, jpeg, and webp magic numbers", () => {
    expect(detectImageType(png)).toBe("image/png");
    expect(detectImageType(jpeg)).toBe("image/jpeg");
    expect(detectImageType(webp)).toBe("image/webp");
  });

  it("rejects svg, renamed text, and empty bytes", () => {
    expect(
      detectImageType(new TextEncoder().encode('<svg xmlns="x"></svg>')),
    ).toBeNull();
    expect(
      detectImageType(new TextEncoder().encode("not really an image")),
    ).toBeNull();
    expect(detectImageType(new Uint8Array())).toBeNull();
  });
});
