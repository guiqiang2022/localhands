"use client";

import type { User } from "firebase/auth";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { ApiClientError, apiRequest } from "@/lib/client/api";
import {
  CATEGORY_IDS,
  categoryLabel,
  type CategoryId,
} from "@/lib/domain/categories";
import {
  DEFAULT_AVAILABILITY,
  isValidTimeWindow,
} from "@/lib/domain/availability";
import type { Availability, TimeWindow } from "@/lib/domain/types";
import {
  moneyToCents,
  providerProfileSchema,
} from "@/lib/domain/validation";
import type { OwnProviderProfile } from "@/lib/server/providers";
import { useAuth } from "./auth-provider";
import { useI18n } from "./i18n-provider";

function centsToInput(cents: number | undefined): string {
  if (cents === undefined) return "";
  return cents % 100 === 0
    ? String(cents / 100)
    : (cents / 100).toFixed(2);
}

function availabilityFor(
  initial: OwnProviderProfile | null,
): Availability {
  if (!initial) return DEFAULT_AVAILABILITY;
  return {
    weekday: { ...initial.availability.weekday },
    weekend: { ...initial.availability.weekend },
  };
}

export function ProviderProfileForm({
  initial,
  user,
}: {
  initial: OwnProviderProfile | null;
  user: User;
}) {
  const { t, locale } = useI18n();
  const { getIdToken } = useAuth();
  const [fields, setFields] = useState({
    displayName: initial?.displayName ?? user.displayName ?? "",
    contactEmail: initial?.contactEmail ?? user.email ?? "",
    category: initial?.category ?? ("cleaning" as CategoryId),
    customCategory: initial?.customCategory ?? "",
    serviceTitle: initial?.serviceTitle ?? "",
    description: initial?.description ?? "",
    priceCents: centsToInput(initial?.priceCents),
    serviceAddress: initial?.serviceLocation.input ?? "",
    serviceRadiusKm: String(initial?.serviceRadiusKm ?? 10),
  });
  const [availability, setAvailability] = useState<Availability>(
    availabilityFor(initial),
  );
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [currentPhotoUrl, setCurrentPhotoUrl] = useState<string | null>(
    initial?.workPhotoUrl ?? null,
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  function clearError(...keys: string[]) {
    setErrors((previous) => {
      let changed = false;
      const next = { ...previous };
      for (const key of keys) {
        if (key in next) {
          delete next[key];
          changed = true;
        }
      }
      return changed ? next : previous;
    });
  }

  function setField<K extends keyof typeof fields>(
    key: K,
    value: (typeof fields)[K],
  ) {
    setFields((previous) => ({ ...previous, [key]: value }));
    setSaved(false);
    setFormError(null);
    clearError(key, key === "serviceAddress" ? "serviceAddress" : key);
  }

  function updateWindow(
    dayType: keyof Availability,
    patch: Partial<TimeWindow>,
  ) {
    setAvailability((previous) => ({
      ...previous,
      [dayType]: { ...previous[dayType], ...patch },
    }));
    setSaved(false);
    setFormError(null);
    clearError("availability");
  }

  function handleCategoryChange(value: CategoryId) {
    setFields((previous) => ({
      ...previous,
      category: value,
      serviceTitle:
        previous.serviceTitle ||
        (value !== "other" ? categoryLabel(locale, value) : ""),
    }));
    setSaved(false);
    clearError("category", "serviceTitle", "customCategory");
  }

  function handlePhotoChange(file: File | null) {
    setPhotoFile(file);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(file ? URL.createObjectURL(file) : null);
    setSaved(false);
    clearError("photo");
    if (file) {
      const allowed = ["image/jpeg", "image/png", "image/webp"];
      if (file.size > 5 * 1024 * 1024 || (file.type && !allowed.includes(file.type))) {
        setErrors((previous) => ({
          ...previous,
          photo: t.providerForm.errors.photo,
        }));
      }
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setFormError(null);
    setSaved(false);

    const nextErrors: Record<string, string> = {};
    const priceCents = moneyToCents(fields.priceCents);
    if (priceCents === null || priceCents < 1 || priceCents > 10_000_000) {
      nextErrors.priceCents = t.providerForm.errors.price;
    }
    const radius = Number(fields.serviceRadiusKm);
    if (!Number.isInteger(radius) || radius < 1 || radius > 100) {
      nextErrors.serviceRadiusKm = t.providerForm.errors.radius;
    }
    if (
      (availability.weekday.enabled &&
        !isValidTimeWindow(availability.weekday)) ||
      (availability.weekend.enabled &&
        !isValidTimeWindow(availability.weekend))
    ) {
      nextErrors.availability = t.providerForm.errors.timeRange;
    }
    if (!currentPhotoUrl && !photoFile) {
      nextErrors.photo = t.providerForm.errors.photoRequired;
    }
    if (photoFile) {
      const allowed = ["image/jpeg", "image/png", "image/webp"];
      if (
        photoFile.size > 5 * 1024 * 1024 ||
        (photoFile.type && !allowed.includes(photoFile.type))
      ) {
        nextErrors.photo = t.providerForm.errors.photo;
      }
    }

    const payload = {
      displayName: fields.displayName.trim(),
      contactEmail: fields.contactEmail.trim(),
      category: fields.category,
      ...(fields.category === "other"
        ? { customCategory: fields.customCategory.trim() }
        : {}),
      serviceTitle: fields.serviceTitle.trim(),
      description: fields.description.trim(),
      priceCents: priceCents ?? 0,
      serviceAddress: fields.serviceAddress.trim(),
      serviceRadiusKm: radius,
      availability,
    };
    const parsed = providerProfileSchema.safeParse(payload);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const top = issue.path[0];
        const key =
          top === undefined
            ? "form"
            : top === "availability"
              ? "availability"
              : String(top);
        if (!nextErrors[key]) nextErrors[key] = t.providerForm.errors.invalid;
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      setFormError(t.providerForm.errors.invalid);
      setSubmitting(false);
      requestAnimationFrame(() => {
        document
          .querySelector<HTMLElement>('[aria-invalid="true"]')
          ?.focus();
      });
      return;
    }

    setErrors({});
    try {
      const token = await getIdToken();
      const formData = new FormData();
      formData.set("profile", JSON.stringify(parsed.success ? parsed.data : payload));
      if (photoFile) formData.set("photo", photoFile);
      const result = await apiRequest<{ profile: OwnProviderProfile }>(
        "/api/provider/profile",
        { method: "PUT", token, formData },
      );
      setCurrentPhotoUrl(result.profile.workPhotoUrl);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
      setPhotoFile(null);
      setSaved(true);
    } catch (error) {
      let message = t.providerForm.errors.generic;
      let field: string | undefined;
      if (error instanceof ApiClientError) {
        field = error.field
          ? error.field.startsWith("availability")
            ? "availability"
            : error.field
          : undefined;
        switch (error.code) {
          case "ADDRESS_NOT_FOUND":
            message = t.providerForm.errors.addressNotFound;
            field = "serviceAddress";
            break;
          case "PHOTO_REQUIRED":
            message = t.providerForm.errors.photoRequired;
            field = "photo";
            break;
          case "INVALID_IMAGE":
          case "IMAGE_TOO_LARGE":
          case "PAYLOAD_TOO_LARGE":
            message = t.providerForm.errors.photo;
            field = "photo";
            break;
          case "INVALID_INPUT":
            message = t.providerForm.errors.invalid;
            break;
          default:
            message = t.providerForm.errors.generic;
        }
      }
      if (field) setErrors({ [field]: message });
      setFormError(message);
    } finally {
      setSubmitting(false);
    }
  }

  const photoSrc = previewUrl ?? currentPhotoUrl;
  const editing = Boolean(initial);

  return (
    <div className="provider-form-stack">
      {saved && (
        <section className="panel form-success" role="status" aria-live="polite">
          <h2>{t.providerForm.savedTitle}</h2>
          <p>{t.providerForm.savedBody}</p>
          <div className="form-success-actions">
            <Link href={`/providers/${user.uid}`} className="btn btn-primary">
              {t.providerForm.viewListing}
            </Link>
            <Link
              href="/dashboard?view=provider"
              className="btn btn-secondary"
            >
              {t.providerForm.goToBookings}
            </Link>
          </div>
        </section>
      )}

      <form className="provider-form" onSubmit={handleSubmit} noValidate>
        {formError && (
          <p className="form-error" role="alert">
            {formError}
          </p>
        )}

        <fieldset className="form-section">
          <legend>{t.providerForm.sectionService}</legend>
          <p className="form-section-hint">
            {t.providerForm.sectionServiceHint}
          </p>
          <div className="form-grid">
            <div className="field">
              <label className="label" htmlFor="provider-display-name">
                {t.providerForm.displayName}
              </label>
              <input
                id="provider-display-name"
                name="displayName"
                className="input"
                type="text"
                autoComplete="name"
                maxLength={60}
                required
                value={fields.displayName}
                onChange={(event) =>
                  setField("displayName", event.target.value)
                }
                aria-invalid={Boolean(errors.displayName) || undefined}
              />
              {errors.displayName && (
                <span className="field-error">{errors.displayName}</span>
              )}
            </div>
            <div className="field">
              <label className="label" htmlFor="provider-contact-email">
                {t.providerForm.contactEmail}
              </label>
              <input
                id="provider-contact-email"
                name="contactEmail"
                className="input"
                type="email"
                autoComplete="email"
                spellCheck={false}
                required
                value={fields.contactEmail}
                onChange={(event) =>
                  setField("contactEmail", event.target.value)
                }
                aria-describedby="provider-contact-email-help"
                aria-invalid={Boolean(errors.contactEmail) || undefined}
              />
              <span className="help" id="provider-contact-email-help">
                {t.providerForm.contactEmailHelp}
              </span>
              {errors.contactEmail && (
                <span className="field-error">{errors.contactEmail}</span>
              )}
            </div>
            <div className="field">
              <label className="label" htmlFor="provider-category">
                {t.providerForm.category}
              </label>
              <select
                id="provider-category"
                name="category"
                className="select"
                value={fields.category}
                onChange={(event) =>
                  handleCategoryChange(event.target.value as CategoryId)
                }
                aria-invalid={Boolean(errors.category) || undefined}
              >
                {CATEGORY_IDS.map((category) => (
                  <option key={category} value={category}>
                    {categoryLabel(locale, category)}
                  </option>
                ))}
              </select>
              {errors.category && (
                <span className="field-error">{errors.category}</span>
              )}
            </div>
            {fields.category === "other" ? (
              <div className="field">
                <label className="label" htmlFor="provider-custom-category">
                  {t.providerForm.customCategory}
                </label>
                <input
                  id="provider-custom-category"
                  name="customCategory"
                  className="input"
                  type="text"
                  maxLength={40}
                  required
                  placeholder={t.providerForm.customCategoryPlaceholder}
                  value={fields.customCategory}
                  onChange={(event) =>
                    setField("customCategory", event.target.value)
                  }
                  aria-invalid={Boolean(errors.customCategory) || undefined}
                />
                {errors.customCategory && (
                  <span className="field-error">{errors.customCategory}</span>
                )}
              </div>
            ) : (
              <div className="field form-field-note" aria-hidden="true">
                <span className="tag">{categoryLabel(locale, fields.category)}</span>
              </div>
            )}
            <div className="field form-span-two">
              <label className="label" htmlFor="provider-service-title">
                {t.providerForm.serviceTitle}
              </label>
              <input
                id="provider-service-title"
                name="serviceTitle"
                className="input"
                type="text"
                maxLength={80}
                required
                placeholder={t.providerForm.serviceTitlePlaceholder}
                value={fields.serviceTitle}
                onChange={(event) =>
                  setField("serviceTitle", event.target.value)
                }
                aria-invalid={Boolean(errors.serviceTitle) || undefined}
              />
              {errors.serviceTitle && (
                <span className="field-error">{errors.serviceTitle}</span>
              )}
            </div>
            <div className="field form-span-two">
              <label className="label" htmlFor="provider-description">
                {t.providerForm.description}
              </label>
              <textarea
                id="provider-description"
                name="description"
                className="textarea"
                minLength={10}
                maxLength={600}
                required
                value={fields.description}
                onChange={(event) =>
                  setField("description", event.target.value)
                }
                aria-describedby="provider-description-help"
                aria-invalid={Boolean(errors.description) || undefined}
              />
              <span className="help" id="provider-description-help">
                {t.providerForm.descriptionHelp}
              </span>
              {errors.description && (
                <span className="field-error">{errors.description}</span>
              )}
            </div>
            <div className="field">
              <label className="label" htmlFor="provider-price">
                {t.providerForm.price}
              </label>
              <input
                id="provider-price"
                name="price"
                className="input"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                required
                value={fields.priceCents}
                onChange={(event) =>
                  setField("priceCents", event.target.value)
                }
                aria-describedby="provider-price-help"
                aria-invalid={Boolean(errors.priceCents) || undefined}
              />
              <span className="help" id="provider-price-help">
                {t.providerForm.priceHelp}
              </span>
              {errors.priceCents && (
                <span className="field-error">{errors.priceCents}</span>
              )}
            </div>
          </div>
        </fieldset>

        <fieldset className="form-section">
          <legend>{t.providerForm.photo}</legend>
          <p className="form-section-hint">{t.providerForm.photoHelp}</p>
          <div className="photo-upload">
            {photoSrc ? (
              <Image
                key={photoSrc}
                src={photoSrc}
                alt={t.providerForm.photoPreviewAlt}
                width={320}
                height={230}
                unoptimized
                className="photo-preview"
              />
            ) : (
              <div className="photo-placeholder" aria-hidden="true">
                +
              </div>
            )}
            <div className="photo-controls">
              <label className="btn btn-secondary photo-button" htmlFor="provider-photo">
                {photoSrc ? t.providerForm.photoChange : t.providerForm.photo}
                <input
                  id="provider-photo"
                  name="photo"
                  className="visually-hidden"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(event) =>
                    handlePhotoChange(event.target.files?.[0] ?? null)
                  }
                  aria-invalid={Boolean(errors.photo) || undefined}
                />
              </label>
              <span className="help">
                {photoFile?.name ?? t.providerForm.photoHelp}
              </span>
              {errors.photo && (
                <span className="field-error">{errors.photo}</span>
              )}
            </div>
          </div>
        </fieldset>

        <fieldset className="form-section">
          <legend>{t.providerForm.sectionArea}</legend>
          <div className="field">
            <label className="label" htmlFor="provider-address">
              {t.providerForm.address}
            </label>
            <input
              id="provider-address"
              name="serviceAddress"
              className="input"
              type="text"
              autoComplete="street-address"
              autoCorrect="off"
              spellCheck={false}
              required
              value={fields.serviceAddress}
              onChange={(event) =>
                setField("serviceAddress", event.target.value)
              }
              aria-describedby="provider-address-help"
              aria-invalid={Boolean(errors.serviceAddress) || undefined}
            />
            <span className="help" id="provider-address-help">
              {t.providerForm.addressHelp}
            </span>
            {errors.serviceAddress && (
              <span className="field-error">{errors.serviceAddress}</span>
            )}
          </div>
          <div className="field">
            <label className="label" htmlFor="provider-radius">
              {t.providerForm.serviceRadius}
            </label>
            <input
              id="provider-radius"
              name="serviceRadiusKm"
              className="input"
              type="number"
              inputMode="numeric"
              min={1}
              max={100}
              step={1}
              required
              value={fields.serviceRadiusKm}
              onChange={(event) =>
                setField("serviceRadiusKm", event.target.value)
              }
              aria-describedby="provider-radius-help"
              aria-invalid={Boolean(errors.serviceRadiusKm) || undefined}
            />
            <span className="help" id="provider-radius-help">
              {t.providerForm.serviceRadiusHelp}
            </span>
            {errors.serviceRadiusKm && (
              <span className="field-error">{errors.serviceRadiusKm}</span>
            )}
          </div>
        </fieldset>

        <fieldset className="form-section">
          <legend>{t.providerForm.sectionHours}</legend>
          <p className="form-section-hint">{t.providerForm.hoursHint}</p>
          <div className="availability-grid">
            {(["weekday", "weekend"] as Array<keyof Availability>).map(
              (dayType) => {
                const window = availability[dayType];
                const title =
                  dayType === "weekday"
                    ? t.providerForm.weekday
                    : t.providerForm.weekend;
                return (
                  <fieldset className="availability-card" key={dayType}>
                    <legend>{title}</legend>
                    <label className="checkbox-row" htmlFor={`${dayType}-enabled`}>
                      <input
                        id={`${dayType}-enabled`}
                        name={`${dayType}Enabled`}
                        type="checkbox"
                        checked={window.enabled}
                        onChange={(event) =>
                          updateWindow(dayType, {
                            enabled: event.target.checked,
                          })
                        }
                      />
                      <span>{t.providerForm.available}</span>
                    </label>
                    <div className="time-row">
                      <div className="field">
                        <label className="label" htmlFor={`${dayType}-start`}>
                          {t.providerForm.start}
                        </label>
                        <input
                          id={`${dayType}-start`}
                          name={`${dayType}Start`}
                          className="input"
                          type="time"
                          required={window.enabled}
                          value={window.start}
                          onChange={(event) =>
                            updateWindow(dayType, {
                              start: event.target.value,
                            })
                          }
                          aria-invalid={
                            Boolean(errors.availability) || undefined
                          }
                        />
                      </div>
                      <div className="field">
                        <label className="label" htmlFor={`${dayType}-end`}>
                          {t.providerForm.end}
                        </label>
                        <input
                          id={`${dayType}-end`}
                          name={`${dayType}End`}
                          className="input"
                          type="time"
                          required={window.enabled}
                          value={window.end}
                          onChange={(event) =>
                            updateWindow(dayType, { end: event.target.value })
                          }
                          aria-invalid={
                            Boolean(errors.availability) || undefined
                          }
                        />
                      </div>
                    </div>
                  </fieldset>
                );
              },
            )}
          </div>
          {errors.availability && (
            <span className="field-error">{errors.availability}</span>
          )}
        </fieldset>

        <div className="provider-form-actions">
          <button
            type="submit"
            className="btn btn-primary"
            disabled={submitting}
          >
            {submitting
              ? t.providerForm.saving
              : editing
                ? t.providerForm.saveEdit
                : t.providerForm.save}
          </button>
        </div>
      </form>
    </div>
  );
}
