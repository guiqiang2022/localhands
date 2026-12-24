import { describe, expect, it } from "vitest";
import { detectImageType } from "@/lib/domain/image";
import {
  escapeHtml,
  moneyToCents,
  validateBookingInput,
  validateProviderInput,
  validateReviewInput,
} from "@/lib/domain/validation";

const provider = {
  displayName: "  Maya Rivera  ",
  contactEmail: "  Maya@Example.com ",
  category: "cleaning",
  serviceTitle: "Home cleaning",
  description: "A careful clean for busy neighbours.",
  priceCents: 5500,
  serviceAddress: "123 King St W, Toronto, ON",
  serviceRadiusKm: 15,
  availability: {
    weekday: { enabled: true, start: "09:00", end: "17:00" },
    weekend: { enabled: false, start: "10:00", end: "16:00" },
  },
};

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
  it("trims and accepts a complete profile", () => {
    const parsed = validateProviderInput(provider);
    expect(parsed.displayName).toBe("Maya Rivera");
    expect(parsed.contactEmail).toBe("Maya@Example.com");
  });

  it("requires a meaningful custom category only for other", () => {
    expect(() =>
      validateProviderInput({ ...provider, category: "other" }),
    ).toThrow();
    expect(() =>
      validateProviderInput({
        ...provider,
        category: "other",
        customCategory: "  ",
      }),
    ).toThrow();
    expect(() =>
      validateProviderInput({
        ...provider,
        category: "other",
        customCategory: "x",
      }),
    ).toThrow();
    expect(() =>
      validateProviderInput({
        ...provider,
        category: "other",
        customCategory: "x".repeat(41),
      }),
    ).toThrow();
    expect(
      validateProviderInput({
        ...provider,
        category: "other",
        customCategory: "  Bike tuning  ",
      }).customCategory,
    ).toBe("Bike tuning");
  });

  it("rejects invalid prices, categories, times, and ranges", () => {
    expect(() =>
      validateProviderInput({ ...provider, priceCents: 0 }),
    ).toThrow();
    expect(() =>
      validateProviderInput({ ...provider, priceCents: 10_000_001 }),
    ).toThrow();
    expect(() =>
      validateProviderInput({ ...provider, priceCents: 12.5 }),
    ).toThrow();
    expect(() =>
      validateProviderInput({ ...provider, category: "not-a-category" }),
    ).toThrow();
    expect(() =>
      validateProviderInput({ ...provider, serviceRadiusKm: 0 }),
    ).toThrow();
    expect(() =>
      validateProviderInput({ ...provider, serviceRadiusKm: 101 }),
    ).toThrow();
    expect(() =>
      validateProviderInput({
        ...provider,
        availability: {
          ...provider.availability,
          weekday: { enabled: true, start: "17:00", end: "09:00" },
        },
      }),
    ).toThrow();
  });

  it("does not require valid start and end times for a disabled day", () => {
    const parsed = validateProviderInput({
      ...provider,
      availability: {
        weekday: { enabled: false, start: "", end: "" },
        weekend: { enabled: false, start: "18:00", end: "09:00" },
      },
    });
    expect(parsed.availability).toEqual({
      weekday: { enabled: false, start: "", end: "" },
      weekend: { enabled: false, start: "18:00", end: "09:00" },
    });
  });
});

describe("booking and review validation", () => {
  const booking = {
    providerId: "provider-uid",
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
    expect(validateBookingInput(booking).doorNumber).toBe("Unit 7");
    expect(() => validateBookingInput({ ...booking, email: "not-an-email" })).toThrow();
    expect(() => validateBookingInput({ ...booking, phone: "123" })).toThrow();
    expect(() =>
      validateBookingInput({ ...booking, phone: "call me" }),
    ).toThrow();
    expect(() => validateBookingInput({ ...booking, doorNumber: "" })).toThrow();
    expect(() =>
      validateBookingInput({ ...booking, address: "x" }),
    ).toThrow();
    expect(() =>
      validateBookingInput({ ...booking, note: "x".repeat(501) }),
    ).toThrow();
    expect(() => validateBookingInput({ ...booking, date: "2026-02-30" })).toThrow();
    expect(() => validateBookingInput({ ...booking, period: "evening" })).toThrow();
  });

  it("accepts rating only, rating plus comment, and up to three photos", () => {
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
        photoPaths: ["reviews/b/a.png", "reviews/b/b.png", "reviews/b/c.png"],
      }).photoPaths,
    ).toHaveLength(3);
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
        photoPaths: ["a", "b", "c", "d"],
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
