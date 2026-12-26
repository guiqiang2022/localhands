import { DateTime } from "luxon";
import { z } from "zod";
import { isValidTimeWindow } from "./availability";
import { CATEGORY_IDS } from "./categories";

const timeWindowSchema = z
  .object({
    enabled: z.boolean(),
    start: z.string(),
    end: z.string(),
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

const availabilitySchema = z
  .object({
    weekday: timeWindowSchema,
    weekend: timeWindowSchema,
  })
  .strict();

const emailSchema = z.string().trim().max(254).pipe(z.email());

export const MAX_PROVIDER_SERVICES = 10;
export const MAX_PROFILE_BODY_BYTES = 28 * 1024 * 1024;
// Keep headroom for multipart boundaries and profile fields when saving many photos.
export const MAX_PROFILE_PHOTO_UPLOAD_BYTES = 25 * 1024 * 1024;
export const MAX_BOOKING_BODY_BYTES = 6 * 1024 * 1024;

const serviceProfileSchema = z
  .object({
    clientKey: z.string().trim().min(1).max(128),
    id: z.string().trim().min(1).max(128).optional(),
    category: z.enum(CATEGORY_IDS),
    customCategory: z.string().trim().min(2).max(40).optional(),
    serviceTitle: z.string().trim().min(2).max(80),
    description: z.string().trim().min(10).max(600),
    priceCents: z.number().int().min(1).max(10_000_000),
    serviceRadiusKm: z.number().int().min(1).max(100),
    availability: availabilitySchema,
  })
  .strict()
  .superRefine((service, ctx) => {
    if (service.category === "other" && !service.customCategory) {
      ctx.addIssue({
        code: "custom",
        path: ["customCategory"],
        message: "Describe the custom service category.",
      });
    }
  });

export const providerProfileSchema = z
  .object({
    revision: z.number().int().min(1).nullable(),
    displayName: z.string().trim().min(1).max(60),
    contactEmail: emailSchema,
    contactPhone: z
      .string()
      .trim()
      .min(5)
      .max(30)
      .regex(/^[0-9+()\-.\s]+$/, "Use digits and common phone punctuation.")
      .optional(),
    serviceAddress: z.string().trim().min(5).max(200),
    services: z.array(serviceProfileSchema).min(1).max(MAX_PROVIDER_SERVICES),
  })
  .strict()
  .superRefine((profile, ctx) => {
    const keys = new Set<string>();
    const ids = new Set<string>();
    for (const [index, service] of profile.services.entries()) {
      if (keys.has(service.clientKey)) {
        ctx.addIssue({
          code: "custom",
          path: ["services", index, "clientKey"],
          message: "Each service needs a unique client key.",
        });
      }
      keys.add(service.clientKey);
      if (service.id) {
        if (ids.has(service.id)) {
          ctx.addIssue({
            code: "custom",
            path: ["services", index, "id"],
            message: "Each existing service may appear only once.",
          });
        }
        ids.add(service.id);
      }
    }
  });

export type ProviderProfileInput = z.infer<typeof providerProfileSchema>;

function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = DateTime.fromISO(value, { zone: "utc" });
  return parsed.isValid && parsed.toISODate() === value;
}

export const bookingCreateSchema = z
  .object({
    providerId: z.string().trim().min(1).max(128),
    serviceId: z.string().trim().min(1).max(128),
    date: z
      .string()
      .refine(isCalendarDate, "Choose a valid calendar date."),
    period: z.enum(["morning", "afternoon"]),
    bookerName: z.string().trim().min(1).max(80),
    email: emailSchema,
    phone: z
      .string()
      .trim()
      .min(5)
      .max(30)
      .regex(/^[0-9+()\-.\s]+$/, "Use digits and common phone punctuation."),
    address: z.string().trim().min(5).max(200),
    doorNumber: z.string().trim().min(1).max(40),
    note: z.string().trim().max(500).optional(),
  })
  .strict();

export type BookingCreateInput = z.infer<typeof bookingCreateSchema>;

export const reviewCreateSchema = z
  .object({
    rating: z.number().int().min(1).max(5),
    comment: z.string().trim().max(1000).optional().default(""),
    photoPaths: z
      .array(z.string().trim().min(1).max(500))
      .max(1)
      .optional()
      .default([]),
    beforePhotoPath: z.string().trim().min(1).max(500).optional(),
  })
  .strict();

export type ReviewCreateInput = z.infer<typeof reviewCreateSchema>;

export const bookingActionSchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("confirm"),
      arrivalTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
    })
    .strict(),
  z.object({ action: z.literal("decline") }).strict(),
  z.object({ action: z.literal("cancel") }).strict(),
  z
    .object({
      action: z.literal("reschedule"),
      date: z
        .string()
        .refine(isCalendarDate, "Choose a valid calendar date."),
      period: z.enum(["morning", "afternoon"]),
    })
    .strict(),
]);

export type BookingActionInput = z.infer<typeof bookingActionSchema>;

export function validateProviderInput(input: unknown): ProviderProfileInput {
  return providerProfileSchema.parse(input);
}

export function validateBookingInput(input: unknown): BookingCreateInput {
  return bookingCreateSchema.parse(input);
}

export function validateReviewInput(input: unknown): ReviewCreateInput {
  return reviewCreateSchema.parse(input);
}

export function moneyToCents(value: string): number | null {
  const match = /^\s*(0|[1-9]\d*)(?:\.(\d{1,2}))?\s*$/.exec(value);
  if (!match) return null;
  const whole = Number(match[1]);
  const fraction = Number((match[2] ?? "").padEnd(2, "0"));
  if (!Number.isSafeInteger(whole)) return null;
  return whole * 100 + fraction;
}

export function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[character]!,
  );
}
