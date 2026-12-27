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

  function updateWindow(
    dayType: keyof Availability,
    patch: Partial<Availability[keyof Availability]>,
  ) {
    setAvailability((current) => ({
      ...current,
      [dayType]: { ...current[dayType], ...patch },
    }));
    setError(null);
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) return;
    setError(null);
    const budgetCents = normalizeBudgetToCents(budget);
    if (budgetCents === null) {
      setError(t.quoteRequest.budgetInvalid);
      return;
    }
    if (
      (availability.weekday.enabled &&
        !(availability.weekday.start < availability.weekday.end)) ||
      (availability.weekend.enabled &&
        !(availability.weekend.start < availability.weekend.end))
    ) {
      setError(t.providerForm.errors.timeRange);
      return;
    }
    if (!title.trim() || !description.trim() || !bookerNameValue.trim() || !emailValue.trim() || !phone.trim() || !address.trim() || !doorNumber.trim()) {
      setError(t.quoteRequest.invalid);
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
        phone: phone.trim(),
        address: address.trim(),
        doorNumber: doorNumber.trim(),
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
        if (caught.code === "ADDRESS_NOT_FOUND") setError(t.quoteRequest.addressNotFound);
        else if (caught.code === "INVALID_INPUT") setError(t.quoteRequest.invalid);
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
          <input id="quote-title" className="input" value={title} onChange={(event) => { setTitle(event.target.value); setError(null); }} placeholder={t.quoteRequest.titlePlaceholder} maxLength={100} required />
        </div>
        <div className="field">
          <label className="label" htmlFor="quote-description">{t.quoteRequest.description}</label>
          <textarea id="quote-description" className="textarea" value={description} onChange={(event) => { setDescription(event.target.value); setError(null); }} placeholder={t.quoteRequest.descriptionPlaceholder} maxLength={1000} required />
          <span className="help">{t.quoteRequest.descriptionHelp}</span>
        </div>
        <div className="quote-form-grid">
          <div className="field">
            <label className="label" htmlFor="quote-budget">{t.quoteRequest.budget}</label>
            <input id="quote-budget" className="input" inputMode="decimal" value={budget} onChange={(event) => { setBudget(event.target.value); setError(null); }} placeholder={t.quoteRequest.budgetPlaceholder} required />
            <span className="help">{t.quoteRequest.budgetHelp}</span>
          </div>
          <div className="field">
            <label className="label" htmlFor="quote-name">{t.booking.name}</label>
            <input id="quote-name" className="input" value={bookerNameValue} onChange={(event) => setBookerName(event.target.value)} autoComplete="name" required />
          </div>
          <div className="field">
            <label className="label" htmlFor="quote-email">{t.booking.email}</label>
            <input id="quote-email" className="input" type="email" value={emailValue} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required />
          </div>
          <div className="field">
            <label className="label" htmlFor="quote-phone">{t.booking.phone}</label>
            <input id="quote-phone" className="input" type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} autoComplete="tel" required aria-describedby="quote-phone-help" />
            <span className="help" id="quote-phone-help">{t.quoteRequest.phoneHelp}</span>
          </div>
          <div className="field">
            <label className="label" htmlFor="quote-address">{t.booking.address}</label>
            <input id="quote-address" className="input" value={address} onChange={(event) => setAddress(event.target.value)} autoComplete="street-address" required />
            <span className="help">{t.booking.addressHelp}</span>
          </div>
          <div className="field">
            <label className="label" htmlFor="quote-door">{t.booking.doorNumber}</label>
            <input id="quote-door" className="input" value={doorNumber} onChange={(event) => setDoorNumber(event.target.value)} required />
            <span className="help">{t.booking.doorNumberHelp}</span>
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
                      />
                    </div>
                  </div>
                </fieldset>
              );
            })}
          </div>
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
