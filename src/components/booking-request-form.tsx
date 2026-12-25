"use client";

import type { User } from "firebase/auth";
import Image from "next/image";
import Link from "next/link";
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { ApiClientError, apiRequest } from "@/lib/client/api";
import type { PublicService } from "@/lib/domain/search";
import type { Period } from "@/lib/domain/types";
import {
  formatCalendarDate,
  formatMoney,
  interpolate,
} from "@/lib/i18n/format";
import type { Messages } from "@/messages";
import { useAuth } from "./auth-provider";
import { useI18n } from "./i18n-provider";

interface BookingFormProps {
  service: PublicService;
  date: string;
  period: Period;
  origin: string;
  returnTo: string;
}

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

function failureFor(
  error: unknown,
  t: Messages,
): { message: string; field?: string } {
  if (!(error instanceof ApiClientError)) {
    return { message: t.booking.errors.generic };
  }
  if (error.code === "INVALID_INPUT" && error.field === "photo") {
    return { message: t.booking.errors.photo, field: "photo" };
  }
  switch (error.code) {
    case "SLOT_TAKEN":
      return { message: t.booking.errors.slotTaken };
    case "BOOKER_BUSY":
      return { message: t.booking.errors.bookerBusy };
    case "SLOT_NOT_OFFERED":
    case "SERVICE_NOT_FOUND":
    case "DATE_IN_PAST":
    case "BOOKING_EXPIRED":
    case "NO_ARRIVAL_TIME_LEFT":
      return { message: t.booking.errors.slotUnavailable };
    case "OUTSIDE_SERVICE_AREA":
      return { message: t.booking.errors.outsideArea, field: error.field };
    case "ADDRESS_NOT_FOUND":
      return { message: t.booking.errors.addressNotFound, field: "address" };
    case "UNAUTHENTICATED":
      return { message: t.booking.errors.auth };
    case "INVALID_INPUT":
      return { message: t.booking.errors.invalid, field: error.field };
    case "INVALID_IMAGE":
    case "IMAGE_TOO_LARGE":
    case "PAYLOAD_TOO_LARGE":
      return { message: t.booking.errors.photo, field: "photo" };
    default:
      return { message: t.booking.errors.generic };
  }
}

export function BookingRequestForm(props: BookingFormProps) {
  const { t } = useI18n();
  const { user, loading: authLoading } = useAuth();

  if (authLoading) {
    return <p role="status">{t.common.loading}</p>;
  }

  if (!user) {
    return (
      <section className="panel sign-in-gate" aria-labelledby="signin-gate-title">
        <h2 id="signin-gate-title">{t.booking.signInTitle}</h2>
        <p>{t.booking.signInBody}</p>
        <Link
          href={`/sign-in?next=${encodeURIComponent(props.returnTo)}`}
          className="btn btn-primary"
        >
          {t.booking.signInCta}
        </Link>
      </section>
    );
  }

  return <SignedInBookingForm {...props} user={user} />;
}

function SignedInBookingForm({
  service,
  date,
  period,
  origin,
  user,
}: Omit<BookingFormProps, "returnTo"> & { user: User }) {
  const { t, locale } = useI18n();
  const { getIdToken } = useAuth();
  const [form, setForm] = useState({
    bookerName: user.displayName ?? "",
    email: user.email ?? "",
    phone: "",
    address: origin,
    doorNumber: "",
    note: "",
  });
  const [submitting, setSubmitting] = useState(false);
  const [failure, setFailure] = useState<{
    message: string;
    field?: string;
  } | null>(null);
  const [bookingId, setBookingId] = useState<string | null>(null);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const previewUrl = useRef<string | null>(null);
  const photoInput = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    };
  }, []);

  if (bookingId) {
    return (
      <section
        className="panel booking-success"
        role="status"
        aria-live="polite"
      >
        <span className="success-mark" aria-hidden="true">
          ✓
        </span>
        <h1>{t.booking.successTitle}</h1>
        <p>
          {interpolate(t.booking.successBody, {
            provider: service.displayName,
          })}
        </p>
        <p className="booking-reference">
          {interpolate(t.booking.successReference, { id: bookingId })}
        </p>
        <p className="booking-offline-note">{t.booking.offlineNote}</p>
        <Link href="/dashboard?view=booker" className="btn btn-primary">
          {t.booking.viewBookings}
        </Link>
      </section>
    );
  }

  const periodLabel =
    period === "morning" ? t.common.morning : t.common.afternoon;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setFailure(null);
    if (
      photoFile &&
      (photoFile.size > MAX_PHOTO_BYTES ||
        (photoFile.type !== "" && !PHOTO_TYPES.includes(photoFile.type)))
    ) {
      setFailure({ message: t.booking.errors.photo, field: "photo" });
      return;
    }
    try {
      const token = await getIdToken();
      const payload = {
        providerId: service.providerId,
        serviceId: service.serviceId,
        date,
        period,
        bookerName: form.bookerName.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        address: form.address.trim(),
        doorNumber: form.doorNumber.trim(),
        ...(form.note.trim() ? { note: form.note.trim() } : {}),
      };
      const result = photoFile
        ? await apiRequest<{ bookingId: string }>("/api/bookings", {
            method: "POST",
            token,
            formData: (() => {
              const body = new FormData();
              for (const [key, value] of Object.entries(payload)) {
                body.set(key, value);
              }
              body.set("photo", photoFile);
              return body;
            })(),
          })
        : await apiRequest<{ bookingId: string }>("/api/bookings", {
            method: "POST",
            token,
            body: payload,
          });
      setBookingId(result.bookingId);
    } catch (error) {
      setFailure(failureFor(error, t));
    } finally {
      setSubmitting(false);
    }
  }

  function updateField(field: keyof typeof form, value: string) {
    setForm((previous) => ({ ...previous, [field]: value }));
    if (failure?.field === field) setFailure(null);
  }

  function handlePhotoChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    previewUrl.current = null;
    if (!file) {
      setPhotoFile(null);
      setPhotoPreview(null);
      return;
    }
    if (
      file.size > MAX_PHOTO_BYTES ||
      (file.type !== "" && !PHOTO_TYPES.includes(file.type))
    ) {
      setPhotoFile(null);
      setPhotoPreview(null);
      setFailure({ message: t.booking.errors.photo, field: "photo" });
      event.target.value = "";
      return;
    }
    const url = URL.createObjectURL(file);
    previewUrl.current = url;
    setPhotoFile(file);
    setPhotoPreview(url);
    if (failure?.field === "photo") setFailure(null);
  }

  function removePhoto() {
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    previewUrl.current = null;
    setPhotoFile(null);
    setPhotoPreview(null);
    if (photoInput.current) photoInput.current.value = "";
    if (failure?.field === "photo") setFailure(null);
  }

  const dateLabel = formatCalendarDate(date, locale);

  return (
    <div className="booking-layout">
      <aside
        className="panel booking-summary"
        aria-label={t.booking.summaryTitle}
      >
        <p className="kicker">{t.booking.summaryTitle}</p>
        <h2>{service.serviceTitle}</h2>
        <p className="booking-provider">{service.displayName}</p>
        <dl className="booking-facts">
          <div>
            <dt>{t.booking.summaryTitle}</dt>
            <dd>
              {dateLabel} · {periodLabel}
            </dd>
          </div>
          <div>
            <dt>{t.booking.priceLabel}</dt>
            <dd>
              {formatMoney(service.priceCents, service.currency, locale)}
            </dd>
          </div>
        </dl>
        <p className="booking-offline-note">{t.booking.offlineNote}</p>
      </aside>

      <section
        className="panel booking-form-panel"
        aria-labelledby="booking-form-title"
      >
        <h2 id="booking-form-title">{t.booking.formTitle}</h2>
        <p className="booking-form-intro">{t.booking.formIntro}</p>
        <form onSubmit={handleSubmit}>
          <div className="field">
            <label className="label" htmlFor="booking-name">
              {t.booking.name}
            </label>
            <input
              id="booking-name"
              name="bookerName"
              className="input"
              type="text"
              autoComplete="name"
              required
              value={form.bookerName}
              onChange={(event) => updateField("bookerName", event.target.value)}
              aria-invalid={failure?.field === "bookerName" || undefined}
            />
          </div>
          <div className="booking-two-col">
            <div className="field">
              <label className="label" htmlFor="booking-email">
                {t.booking.email}
              </label>
              <input
                id="booking-email"
                name="email"
                className="input"
                type="email"
                autoComplete="email"
                spellCheck={false}
                required
                value={form.email}
                onChange={(event) => updateField("email", event.target.value)}
                aria-invalid={failure?.field === "email" || undefined}
              />
            </div>
            <div className="field">
              <label className="label" htmlFor="booking-phone">
                {t.booking.phone}
              </label>
              <input
                id="booking-phone"
                name="phone"
                className="input"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                required
                value={form.phone}
                onChange={(event) => updateField("phone", event.target.value)}
                aria-invalid={failure?.field === "phone" || undefined}
              />
            </div>
          </div>
          <div className="field">
            <label className="label" htmlFor="booking-address">
              {t.booking.address}
            </label>
            <input
              id="booking-address"
              name="address"
              className="input"
              type="text"
              autoComplete="street-address"
              autoCorrect="off"
              spellCheck={false}
              required
              value={form.address}
              onChange={(event) => updateField("address", event.target.value)}
              aria-describedby="booking-address-help"
              aria-invalid={failure?.field === "address" || undefined}
            />
            <span className="help" id="booking-address-help">
              {t.booking.addressHelp}
            </span>
          </div>
          <div className="field">
            <label className="label" htmlFor="booking-door">
              {t.booking.doorNumber}
            </label>
            <input
              id="booking-door"
              name="doorNumber"
              className="input"
              type="text"
              autoComplete="address-line2"
              required
              value={form.doorNumber}
              onChange={(event) => updateField("doorNumber", event.target.value)}
              aria-describedby="booking-door-help"
              aria-invalid={failure?.field === "doorNumber" || undefined}
            />
            <span className="help" id="booking-door-help">
              {t.booking.doorNumberHelp}
            </span>
          </div>
          <div className="field">
            <label className="label" htmlFor="booking-note">
              {t.booking.note}
            </label>
            <textarea
              id="booking-note"
              name="note"
              className="textarea"
              maxLength={500}
              value={form.note}
              onChange={(event) => updateField("note", event.target.value)}
              aria-describedby="booking-note-help"
              aria-invalid={failure?.field === "note" || undefined}
            />
            <span className="help" id="booking-note-help">
              {t.booking.noteHelp}
            </span>
          </div>
          <div className="field booking-photo-field">
            <label className="label" htmlFor="booking-photo">
              {t.booking.photoLabel}
            </label>
            <div className="photo-picker">
              {photoPreview && (
                <Image
                  src={photoPreview}
                  alt={t.booking.photoPreviewAlt}
                  width={220}
                  height={150}
                  unoptimized
                  className="photo-picker-preview"
                />
              )}
              <div className="photo-picker-controls">
                <label
                  className="btn btn-secondary btn-small photo-button"
                  htmlFor="booking-photo"
                >
                  {photoFile
                    ? t.booking.photoChange
                    : t.booking.photoChoose}
                  <input
                    ref={photoInput}
                    id="booking-photo"
                    name="photo"
                    className="visually-hidden"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handlePhotoChange}
                    aria-describedby="booking-photo-help"
                    aria-invalid={failure?.field === "photo" || undefined}
                    aria-errormessage={
                      failure?.field === "photo"
                        ? "booking-photo-error"
                        : undefined
                    }
                  />
                </label>
                {photoFile && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-small"
                    onClick={removePhoto}
                  >
                    {t.booking.photoRemove}
                  </button>
                )}
              </div>
            </div>
            <span className="help" id="booking-photo-help">
              {t.booking.photoHelp}
            </span>
            {failure?.field === "photo" && (
              <span className="field-error" id="booking-photo-error" role="alert">
                {failure.message}
              </span>
            )}
          </div>
          {failure && failure.field !== "photo" && (
            <p className="form-error" role="alert">
              {failure.message}
            </p>
          )}
          <button
            type="submit"
            className="btn btn-primary booking-submit"
            disabled={submitting}
          >
            {submitting ? t.booking.submitting : t.booking.submit}
          </button>
        </form>
      </section>
    </div>
  );
}
