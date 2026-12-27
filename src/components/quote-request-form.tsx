"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { useAuth } from "@/components/auth-provider";
import { useI18n } from "@/components/i18n-provider";
import { ApiClientError, apiRequest } from "@/lib/client/api";
import { normalizeBudgetToCents } from "@/lib/domain/quote-requests";
import type { Availability } from "@/lib/domain/types";

function defaultVisitAvailability(): Availability {
  return {
    weekday: { enabled: true, start: "09:00", end: "17:00" },
    weekend: { enabled: true, start: "10:00", end: "16:00" },
  };
}

type FieldKey =
  | "title"
  | "description"
  | "budget"
  | "name"
  | "email"
  | "phone"
  | "address"
  | "doorNumber"
  | "visitTimes";

const fieldIds: Record<FieldKey, string> = {
  title: "quote-title",
  description: "quote-description",
  budget: "quote-budget",
  name: "quote-name",
  email: "quote-email",
  phone: "quote-phone",
  address: "quote-address",
  doorNumber: "quote-door",
  visitTimes: "quote-visit-weekday-end",
};

export function QuoteRequestForm({
  initialAddress,
  initialTitle,
}: {
  initialAddress: string;
  initialTitle: string;
}) {
  const { t } = useI18n();
  const { user, loading: authLoading, getIdToken } = useAuth();
  const [title, setTitle] = useState(initialTitle);
  const [description, setDescription] = useState("");
  const [budget, setBudget] = useState("100.00");
  const [bookerName, setBookerName] = useState<string | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState(initialAddress);
  const [doorNumber, setDoorNumber] = useState("");
  const [availability, setAvailability] = useState<Availability>(defaultVisitAvailability);
  const [photo, setPhoto] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const previewRef = useRef<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<FieldKey, string>>>({});
  const [success, setSuccess] = useState(false);

  const bookerNameValue = bookerName ?? user?.displayName ?? "";
  const emailValue = email ?? user?.email ?? "";

  useEffect(() => () => {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
  }, []);

  function choosePhoto(file: File | null) {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = file ? URL.createObjectURL(file) : null;
    setPhoto(file);
    setPreviewUrl(previewRef.current);
  }

  function clearFieldError(key: FieldKey) {
    setFieldErrors((current) => {
      if (!current[key]) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
    setError(null);
  }

  function fieldError(key: FieldKey, message: string) {
    return fieldErrors[key] ? (
      <span className="field-error" id={`${fieldIds[key]}-error`}>{message}</span>
    ) : null;
  }

  function focusFirstError(errors: Partial<Record<FieldKey, string>>) {
    const first = (Object.keys(fieldIds) as FieldKey[]).find((key) => errors[key]);
    if (!first) return;
    requestAnimationFrame(() => document.getElementById(fieldIds[first])?.focus());
  }

  function validateFields(budgetCents: number | null): Partial<Record<FieldKey, string>> {
    const next: Partial<Record<FieldKey, string>> = {};
    const errors = t.quoteRequest.fieldErrors;
    const titleLength = title.trim().length;
    const descriptionLength = description.trim().length;
    if (titleLength < 2 || titleLength > 100) next.title = errors.title;
    if (descriptionLength < 10 || descriptionLength > 1000) next.description = errors.description;
    if (budgetCents === null) next.budget = t.quoteRequest.budgetInvalid;
    if (!bookerNameValue.trim() || bookerNameValue.trim().length > 80) next.name = errors.name;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailValue.trim())) next.email = errors.email;
    const phoneValue = phone.trim();
    if (
      phoneValue.length > 0 &&
      (phoneValue.length < 5 || phoneValue.length > 30 || !/^[0-9+()\-.\s]+$/.test(phoneValue))
    ) {
      next.phone = errors.phone;
    }
    if (address.trim().length < 5) next.address = errors.address;
    if (doorNumber.trim().length > 40) next.doorNumber = errors.doorNumber;
    if (
      (["weekday", "weekend"] as const).some(
        (dayType) =>
          availability[dayType].enabled &&
          (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(availability[dayType].start) ||
            !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(availability[dayType].end) ||
            !(availability[dayType].start < availability[dayType].end)),
      )
    ) {
      next.visitTimes = errors.timeRange;
    }
    return next;
  }

  function fieldForServer(field?: string): FieldKey | null {
    if (!field) return null;
    if (field === "budgetCents") return "budget";
    if (field === "bookerName") return "name";
    if (field.startsWith("availability")) return "visitTimes";
    const key = field.split(".")[0] as FieldKey;
    return key in fieldIds ? key : null;
  }

  function messageForField(key: FieldKey): string {
    const errors = t.quoteRequest.fieldErrors;
    if (key === "title") return errors.title;
    if (key === "description") return errors.description;
    if (key === "budget") return t.quoteRequest.budgetInvalid;
    if (key === "name") return errors.name;
    if (key === "email") return errors.email;
    if (key === "phone") return errors.phone;
    if (key === "address") return errors.address;
    if (key === "doorNumber") return errors.doorNumber;
    return errors.timeRange;
  }

  function updateWindow(
    dayType: keyof Availability,
    patch: Partial<Availability[keyof Availability]>,
  ) {
    setAvailability((current) => ({
      ...current,
      [dayType]: { ...current[dayType], ...patch },
    }));
    clearFieldError("visitTimes");
    setError(null);
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) return;
    setError(null);
    const budgetCents = normalizeBudgetToCents(budget);
    const validation = validateFields(budgetCents);
    setFieldErrors(validation);
    if (Object.keys(validation).length > 0 || budgetCents === null) {
      focusFirstError(validation);
      return;
    }
    setSubmitting(true);
    try {
      const token = await getIdToken();
      const request = {
        title: title.trim(),
        description: description.trim(),
        budgetCents,
        bookerName: bookerNameValue.trim(),
        email: emailValue.trim(),
        ...(phone.trim() ? { phone: phone.trim() } : {}),
        address: address.trim(),
        ...(doorNumber.trim() ? { doorNumber: doorNumber.trim() } : {}),
        availability,
      };
      const form = new FormData();
      form.set("request", JSON.stringify(request));
      if (photo) form.set("photo", photo);
      await apiRequest<{ request: { id: string } }>("/api/quote-requests", {
        method: "POST",
        token,
        formData: form,
      });
      setSuccess(true);
    } catch (caught) {
      if (caught instanceof ApiClientError) {
        if (caught.code === "ADDRESS_NOT_FOUND") {
          const next = { address: t.quoteRequest.addressNotFound };
          setFieldErrors(next);
          focusFirstError(next);
        } else if (caught.code === "INVALID_INPUT") {
          const key = fieldForServer(caught.field);
          if (key) {
            const next = { [key]: messageForField(key) };
            setFieldErrors(next);
            focusFirstError(next);
          } else {
            setError(t.quoteRequest.invalid);
          }
        }
        else if (caught.code === "UNAUTHENTICATED") setError(t.quoteRequest.signInTitle);
        else setError(t.quoteRequest.error);
      } else setError(t.quoteRequest.error);
    } finally {
      setSubmitting(false);
    }
  }

  if (authLoading) {
    return (
      <div className="shell quote-request-page">
        <p role="status" className="loading-line">{t.common.loading}</p>
      </div>
    );
  }
  if (!user) {
    const nextParams = new URLSearchParams();
    if (initialAddress) nextParams.set("address", initialAddress);
    if (initialTitle) nextParams.set("q", initialTitle);
    const suffix = nextParams.toString();
    const next = `/requests/new${suffix ? `?${suffix}` : ""}`;
    return (
      <div className="shell quote-request-page">
        <header className="page-heading">
          <p className="kicker">{t.quoteRequest.formKicker}</p>
          <h1>{t.quoteRequest.formTitle}</h1>
          <p className="page-lead">{t.quoteRequest.formIntro}</p>
        </header>
        <section className="panel sign-in-gate" aria-labelledby="quote-signin-title">
          <h2 id="quote-signin-title">{t.quoteRequest.signInTitle}</h2>
          <p>{t.quoteRequest.signInBody}</p>
          <Link href={`/sign-in?next=${encodeURIComponent(next)}`} className="btn btn-primary">
            {t.quoteRequest.signInCta}
          </Link>
        </section>
      </div>
    );
  }
  if (success) {
    return (
      <div className="shell quote-request-page">
        <section className="panel form-success" role="status">
          <h1>{t.quoteRequest.successTitle}</h1>
          <p>{t.quoteRequest.successBody}</p>
          <div className="form-success-actions">
            <Link href="/dashboard?view=quotes" className="btn btn-primary">
              {t.quoteRequest.viewMyQuotes}
            </Link>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="shell quote-request-page">
      <header className="page-heading">
        <p className="kicker">{t.quoteRequest.formKicker}</p>
        <h1>{t.quoteRequest.formTitle}</h1>
        <p className="page-lead">{t.quoteRequest.formIntro}</p>
      </header>
      <form className="panel quote-request-form" onSubmit={(event) => void submit(event)} noValidate>
        <h2>{t.quoteRequest.formKicker}</h2>
        <div className="field">
          <label className="label" htmlFor="quote-title">{t.quoteRequest.title}</label>
          <input id="quote-title" className="input" value={title} onChange={(event) => { setTitle(event.target.value); clearFieldError("title"); }} placeholder={t.quoteRequest.titlePlaceholder} maxLength={100} required aria-invalid={Boolean(fieldErrors.title) || undefined} aria-describedby={fieldErrors.title ? "quote-title-error" : undefined} />
          {fieldError("title", t.quoteRequest.fieldErrors.title)}
        </div>
        <div className="field">
          <label className="label" htmlFor="quote-description">{t.quoteRequest.description}</label>
          <textarea id="quote-description" className="textarea" value={description} onChange={(event) => { setDescription(event.target.value); clearFieldError("description"); }} placeholder={t.quoteRequest.descriptionPlaceholder} maxLength={1000} required aria-invalid={Boolean(fieldErrors.description) || undefined} aria-describedby={fieldErrors.description ? "quote-description-error" : undefined} />
          <span className="help">{t.quoteRequest.descriptionHelp}</span>
          {fieldError("description", t.quoteRequest.fieldErrors.description)}
        </div>
        <div className="quote-form-grid">
          <div className="field">
            <label className="label" htmlFor="quote-budget">{t.quoteRequest.budget}</label>
            <input id="quote-budget" className="input" inputMode="decimal" value={budget} onChange={(event) => { setBudget(event.target.value); clearFieldError("budget"); }} placeholder={t.quoteRequest.budgetPlaceholder} required aria-invalid={Boolean(fieldErrors.budget) || undefined} aria-describedby={fieldErrors.budget ? "quote-budget-error" : undefined} />
            <span className="help">{t.quoteRequest.budgetHelp}</span>
            {fieldError("budget", t.quoteRequest.budgetInvalid)}
          </div>
          <div className="field">
            <label className="label" htmlFor="quote-name">{t.booking.name}</label>
            <input id="quote-name" className="input" value={bookerNameValue} onChange={(event) => { setBookerName(event.target.value); clearFieldError("name"); }} autoComplete="name" required aria-invalid={Boolean(fieldErrors.name) || undefined} aria-describedby={fieldErrors.name ? "quote-name-error" : undefined} />
            {fieldError("name", t.quoteRequest.fieldErrors.name)}
          </div>
          <div className="field">
            <label className="label" htmlFor="quote-email">{t.booking.email}</label>
            <input id="quote-email" className="input" type="email" value={emailValue} onChange={(event) => { setEmail(event.target.value); clearFieldError("email"); }} autoComplete="email" required aria-invalid={Boolean(fieldErrors.email) || undefined} aria-describedby={fieldErrors.email ? "quote-email-error" : undefined} />
            {fieldError("email", t.quoteRequest.fieldErrors.email)}
          </div>
          <div className="field">
            <label className="label" htmlFor="quote-phone">{t.booking.phone}</label>
            <input id="quote-phone" className="input" type="tel" value={phone} onChange={(event) => { setPhone(event.target.value); clearFieldError("phone"); }} autoComplete="tel" aria-describedby={fieldErrors.phone ? "quote-phone-error" : "quote-phone-help"} aria-invalid={Boolean(fieldErrors.phone) || undefined} />
            <span className="help" id="quote-phone-help">{t.quoteRequest.phoneHelp}</span>
            {fieldError("phone", t.quoteRequest.fieldErrors.phone)}
          </div>
          <div className="field">
            <label className="label" htmlFor="quote-address">{t.booking.address}</label>
            <input id="quote-address" className="input" value={address} onChange={(event) => { setAddress(event.target.value); clearFieldError("address"); }} autoComplete="street-address" required aria-invalid={Boolean(fieldErrors.address) || undefined} aria-describedby={fieldErrors.address ? "quote-address-error" : undefined} />
            <span className="help">{t.booking.addressHelp}</span>
            {fieldError("address", fieldErrors.address ?? t.quoteRequest.fieldErrors.address)}
          </div>
          <div className="field">
            <label className="label" htmlFor="quote-door">{t.booking.doorNumber}</label>
            <input id="quote-door" className="input" value={doorNumber} onChange={(event) => { setDoorNumber(event.target.value); clearFieldError("doorNumber"); }} maxLength={40} aria-invalid={Boolean(fieldErrors.doorNumber) || undefined} aria-describedby={fieldErrors.doorNumber ? "quote-door-error" : undefined} />
            <span className="help">{t.quoteRequest.doorNumberHelp}</span>
            {fieldError("doorNumber", t.quoteRequest.fieldErrors.doorNumber)}
          </div>
        </div>
<fieldset className="quote-visit-times">
          <legend className="label">{t.quoteRequest.visitTimesTitle}</legend>
          <p className="help">{t.quoteRequest.visitTimesHelp}</p>
          <div className="availability-grid">
            {(["weekday", "weekend"] as Array<keyof Availability>).map((dayType) => {
              const window = availability[dayType];
              const title = dayType === "weekday" ? t.providerForm.weekday : t.providerForm.weekend;
              return (
                <fieldset className="availability-card" key={dayType}>
                  <legend>{title}</legend>
                  <label className="checkbox-row" htmlFor={`quote-visit-${dayType}-enabled`}>
                    <input
                      id={`quote-visit-${dayType}-enabled`}
                      type="checkbox"
                      checked={window.enabled}
                      onChange={(event) => updateWindow(dayType, { enabled: event.target.checked })}
                    />
                    <span>{t.quoteRequest.availableOnDays}</span>
                  </label>
                  <div className="time-row">
                    <div className="field">
                      <label className="label" htmlFor={`quote-visit-${dayType}-start`}>{t.providerForm.start}</label>
                      <input
                        id={`quote-visit-${dayType}-start`}
                        className="input"
                        type="time"
                        required={window.enabled}
                        value={window.start}
                        onChange={(event) => updateWindow(dayType, { start: event.target.value })}
                        aria-invalid={Boolean(fieldErrors.visitTimes) || undefined}
                        aria-describedby={fieldErrors.visitTimes ? "quote-visit-weekday-end-error" : undefined}
                      />
                    </div>
                    <div className="field">
                      <label className="label" htmlFor={`quote-visit-${dayType}-end`}>{t.providerForm.end}</label>
                      <input
                        id={`quote-visit-${dayType}-end`}
                        className="input"
                        type="time"
                        required={window.enabled}
                        value={window.end}
                        onChange={(event) => updateWindow(dayType, { end: event.target.value })}
                        aria-invalid={Boolean(fieldErrors.visitTimes) || undefined}
                        aria-describedby={fieldErrors.visitTimes ? "quote-visit-weekday-end-error" : undefined}
                      />
                    </div>
                  </div>
                </fieldset>
              );
            })}
          </div>
          {fieldError("visitTimes", t.quoteRequest.fieldErrors.timeRange)}
        </fieldset>

        <div className="field">
          <span className="label">{t.booking.photoLabel}</span>
          <span className="help">{t.booking.photoHelp}</span>
          <div className="photo-upload quote-photo-upload">
            {previewUrl ? (
              <figure className="quote-photo-preview">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={previewUrl} alt={t.booking.photoPreviewAlt} />
              </figure>
            ) : (
              <div className="photo-placeholder" aria-hidden="true">+</div>
            )}
            <div className="photo-controls">
              <label className="btn btn-secondary photo-button" htmlFor="quote-photo">
                {photo ? t.booking.photoChange : t.booking.photoChoose}
                <input
                  id="quote-photo"
                  className="visually-hidden"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(event) => choosePhoto(event.target.files?.[0] ?? null)}
                />
              </label>
              {photo ? (
                <button type="button" className="btn btn-secondary" onClick={() => choosePhoto(null)}>
                  {t.booking.photoRemove}
                </button>
              ) : null}
            </div>
          </div>
        </div>
        <p className="help">{t.booking.offlineNote}</p>
        {error ? <p className="form-error" role="alert">{error}</p> : null}
        <div className="form-success-actions">
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? t.quoteRequest.submitting : t.quoteRequest.submit}
          </button>
        </div>
      </form>
    </div>
  );
}
