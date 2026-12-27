import { z } from "zod";
import { isValidTimeWindow } from "./availability";

export const QUOTE_BUDGET_MIN_CENTS = 100;
export const QUOTE_BUDGET_MAX_CENTS = 10_000_000;
export const QUOTE_TITLE_MAX_LENGTH = 100;
export const QUOTE_DESCRIPTION_MAX_LENGTH = 1000;
export const QUOTE_MESSAGE_MAX_LENGTH = 500;
export const MAX_QUOTE_REQUEST_BODY_BYTES = 6 * 1024 * 1024;

const moneySchema = z
  .number()
  .int()
  .min(QUOTE_BUDGET_MIN_CENTS)
  .max(QUOTE_BUDGET_MAX_CENTS);

const visitWindowSchema = z
  .object({
    enabled: z.boolean(),
    start: z.string().trim().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
    end: z.string().trim().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
  })
  .strict()
  .superRefine((window, ctx) => {
    if (window.enabled && !isValidTimeWindow(window)) {
      ctx.addIssue({
        code: "custom",
        path: ["end"],
        message: "The end time must be later than the start time.",
      });
    }
  });

export const visitAvailabilitySchema = z
  .object({ weekday: visitWindowSchema, weekend: visitWindowSchema })
  .strict();

export const quoteRequestInputSchema = z
  .object({
    title: z.string().trim().min(2).max(QUOTE_TITLE_MAX_LENGTH),
    description: z.string().trim().min(10).max(QUOTE_DESCRIPTION_MAX_LENGTH),
    budgetCents: moneySchema,
    bookerName: z.string().trim().min(1).max(80),
    email: z.string().trim().max(254).pipe(z.email()),
    phone: z
      .string()
      .trim()
      .max(30)
      .refine(
        (value) => value === "" || (value.length >= 5 && /^[0-9+()\-.\s]+$/.test(value)),
        "Use digits and common phone punctuation.",
      )
      .optional(),
    address: z.string().trim().min(5).max(200),
    doorNumber: z.string().trim().max(40).optional(),
    note: z.string().trim().max(500).optional(),
    availability: visitAvailabilitySchema,
  })
  .strict();
export type QuoteRequestInput = z.infer<typeof quoteRequestInputSchema>;

export const quoteInquirySchema = z
  .object({
    amountCents: moneySchema,
    message: z.string().trim().max(QUOTE_MESSAGE_MAX_LENGTH).optional(),
  })
  .strict();
export type QuoteInquiryInput = z.infer<typeof quoteInquirySchema>;

export const quotePatchSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("close") }).strict(),
  z
    .object({
      action: z.literal("selectQuote"),
      quoteId: z.string().trim().min(1).max(128),
    })
    .strict(),
]);
export type QuotePatchInput = z.infer<typeof quotePatchSchema>;

export function normalizeBudgetToCents(value: string | number): number | null {
  const text = String(value).trim();
  const match = /^(0|[1-9]\d*)(?:\.(\d{1,2}))?$/.exec(text);
  if (!match) return null;
  const cents = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  if (
    !Number.isSafeInteger(cents) ||
    cents < QUOTE_BUDGET_MIN_CENTS ||
    cents > QUOTE_BUDGET_MAX_CENTS
  ) {
    return null;
  }
  return cents;
}

export function maximumServiceRadiusKm(
  services: readonly { serviceRadiusKm: number }[],
): number {
  let max = 0;
  for (const service of services) {
    if (
      Number.isFinite(service.serviceRadiusKm) &&
      service.serviceRadiusKm > max
    ) {
      max = service.serviceRadiusKm;
    }
  }
  return max;
}

export function isQuoteReachable(
  distanceKm: number,
  maxRadiusKm: number,
): boolean {
  return Number.isFinite(distanceKm) && distanceKm <= maxRadiusKm;
}

export function formatServiceArea(formattedAddress: string): string {
  const parts = formattedAddress
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length <= 1) return formattedAddress.trim();
  return parts.slice(1).join(", ");
}
