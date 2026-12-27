import { describe, expect, it } from "vitest";
import {
  formatServiceArea,
  isQuoteReachable,
  maximumServiceRadiusKm,
  normalizeBudgetToCents,
  quoteInquirySchema,
  quoteRequestInputSchema,
} from "@/lib/domain/quote-requests";

const request = {
  title: "Need help moving a sofa",
  description: "Please help move one sofa up two flights of stairs.",
  budgetCents: 12550,
  bookerName: "Alex Booker",
  email: "alex@example.com",
  phone: "+1 416 555 0100",
  address: "123 King St W, Toronto, ON",
  doorNumber: "Unit 7",
  availability: {
    weekday: { enabled: true, start: "09:00", end: "17:00" },
    weekend: { enabled: true, start: "10:00", end: "16:00" },
  },
};

describe("quote request validation", () => {
  it("accepts a complete request and trims its text", () => {
    expect(
      quoteRequestInputSchema.parse({
        ...request,
        title: "  Sofa move  ",
        note: "  Ring the bell  ",
      }),
    ).toMatchObject({ title: "Sofa move", note: "Ring the bell" });
  });

  it("rejects short text, bad email, missing contact fields and extra fields", () => {
    expect(quoteRequestInputSchema.safeParse({ ...request, title: "x" }).success).toBe(false);
    expect(quoteRequestInputSchema.safeParse({ ...request, description: "short" }).success).toBe(false);
    expect(quoteRequestInputSchema.safeParse({ ...request, email: "not-an-email" }).success).toBe(false);
    expect(quoteRequestInputSchema.safeParse({ ...request, phone: "abc" }).success).toBe(false);
    expect(quoteRequestInputSchema.safeParse({ ...request, unexpected: true }).success).toBe(false);
  });

  it("accepts budget cents in range and rejects floats and non-positive values", () => {
    for (const budgetCents of [100, 12550, 10_000_000]) {
      expect(quoteRequestInputSchema.safeParse({ ...request, budgetCents }).success).toBe(true);
    }
    for (const budgetCents of [0, -100, 125.5, 10_000_001]) {
      expect(quoteRequestInputSchema.safeParse({ ...request, budgetCents }).success).toBe(false);
    }
  });

  it("accepts an optional quote message only up to 500 characters", () => {
    expect(quoteInquirySchema.safeParse({ amountCents: 8900 }).success).toBe(true);
    expect(quoteInquirySchema.safeParse({ amountCents: 8900, message: "x".repeat(501) }).success).toBe(false);
    expect(quoteInquirySchema.safeParse({ amountCents: 0 }).success).toBe(false);
  });

  it("accepts weekly visit windows and rejects an enabled window whose end is not after its start", () => {
    expect(quoteRequestInputSchema.safeParse(request).success).toBe(true);
    expect(
      quoteRequestInputSchema.safeParse({
        ...request,
        availability: {
          weekday: { enabled: true, start: "17:00", end: "09:00" },
          weekend: { enabled: false, start: "10:00", end: "16:00" },
        },
      }).success,
    ).toBe(false);
  });

  it("accepts a quote request without phone or door number", () => {
    const { phone: _phone, doorNumber: _doorNumber, ...withoutOptional } = request;
    void _phone;
    void _doorNumber;
    expect(quoteRequestInputSchema.safeParse(withoutOptional).success).toBe(true);
    expect(
      quoteRequestInputSchema.safeParse({ ...request, phone: "", doorNumber: "" }).success,
    ).toBe(true);
  });
});

describe("quote budget input", () => {
  it("parses whole dollars and one or two decimals to cents", () => {
    expect(normalizeBudgetToCents("125")).toBe(12500);
    expect(normalizeBudgetToCents("125.5")).toBe(12550);
    expect(normalizeBudgetToCents(" 125.50 ")).toBe(12550);
    expect(normalizeBudgetToCents(125.5)).toBe(12550);
  });

  it("rejects zero, negative, NaN, more than two decimals and over-limit values", () => {
    for (const value of ["0", "-1", "abc", "1.234", "100000.01", "100001", ""]) {
      expect(normalizeBudgetToCents(value)).toBeNull();
    }
  });
});

describe("provider reach helpers", () => {
  it("uses the largest service radius and never treats an empty list as reach", () => {
    expect(maximumServiceRadiusKm([])).toBe(0);
    expect(maximumServiceRadiusKm([{ serviceRadiusKm: 4 }, { serviceRadiusKm: 15 }])).toBe(15);
    expect(isQuoteReachable(15, 15)).toBe(true);
    expect(isQuoteReachable(15.01, 15)).toBe(false);
    expect(isQuoteReachable(0, 0)).toBe(true);
    expect(isQuoteReachable(Number.NaN, 15)).toBe(false);
  });

  it("removes the street component from the provider-visible area", () => {
    expect(formatServiceArea("123 King St W, Toronto, ON")).toBe("Toronto, ON");
    expect(formatServiceArea("Toronto")).toBe("Toronto");
  });
});
