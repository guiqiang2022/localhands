"use client";

import type { User } from "firebase/auth";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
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
  MAX_PROFILE_PHOTO_UPLOAD_BYTES,
  MAX_PROVIDER_SERVICES,
  moneyToCents,
  providerProfileSchema,
} from "@/lib/domain/validation";
import { interpolate } from "@/lib/i18n/format";
import type {
  OwnProviderProfile,
  OwnProviderService,
} from "@/lib/server/providers";
import { useAuth } from "./auth-provider";
import { useI18n } from "./i18n-provider";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

type ServiceFormState = {
  clientKey: string;
  id?: string;
  category: CategoryId;
  customCategory: string;
  serviceTitle: string;
  description: string;
  priceCents: string;
  serviceRadiusKm: string;
  availability: Availability;
  currentPhotoUrl: string | null;
  photoFile: File | null;
  previewUrl: string | null;
};

function centsToInput(cents: number | undefined): string {
  if (cents === undefined) return "";
  return cents % 100 === 0
    ? String(cents / 100)
    : (cents / 100).toFixed(2);
}

function freshAvailability(): Availability {
  return {
    weekday: { ...DEFAULT_AVAILABILITY.weekday },
    weekend: { ...DEFAULT_AVAILABILITY.weekend },
  };
}

function blankService(clientKey: string): ServiceFormState {
  return {
    clientKey,
    category: "cleaning",
    customCategory: "",
    serviceTitle: "",
    description: "",
    priceCents: "",
    serviceRadiusKm: "10",
    availability: freshAvailability(),
    currentPhotoUrl: null,
    photoFile: null,
    previewUrl: null,
  };
}

function serviceFromInitial(service: OwnProviderService): ServiceFormState {
  return {
    clientKey: service.id,
    id: service.id,
    category: service.category,
    customCategory: service.customCategory ?? "",
    serviceTitle: service.serviceTitle,
    description: service.description,
    priceCents: centsToInput(service.priceCents),
    serviceRadiusKm: String(service.serviceRadiusKm),
    availability: {
      weekday: { ...service.availability.weekday },
      weekend: { ...service.availability.weekend },
    },
    currentPhotoUrl: service.workPhotoUrl,
    photoFile: null,
    previewUrl: null,
  };
}

function isInvalidImage(file: File): boolean {
  return (
    file.size > MAX_IMAGE_BYTES ||
    (file.type !== "" && !ALLOWED_IMAGE_TYPES.includes(file.type))
  );
}

function serviceFieldKey(
  services: ServiceFormState[],
  field: string | undefined,
): string | undefined {
  if (!field) return undefined;
  const match = /^services\.(\d+)\.([^.]+)/.exec(field);
  if (!match) return undefined;
  const service = services[Number(match[1])];
  return service ? `${service.clientKey}.${match[2]}` : undefined;
}

export function ProviderProfileForm({
  initial,
  user,
  onSaved,
}: {
  initial: OwnProviderProfile | null;
  user: User;
  onSaved?: (profile: OwnProviderProfile) => void;
}) {
  const { t, locale } = useI18n();
  const { getIdToken, refreshProviderStatus } = useAuth();
  const [fields, setFields] = useState({
    displayName: initial?.displayName ?? user.displayName ?? "",
    contactEmail: initial?.contactEmail ?? user.email ?? "",
    contactPhone: initial?.contactPhone ?? "",
    serviceAddress: initial?.serviceLocation.input ?? "",
  });
  const [services, setServices] = useState<ServiceFormState[]>(() =>
    initial
      ? initial.services.map(serviceFromInitial)
      : [blankService("draft-new-1")],
  );
  const [revision, setRevision] = useState<number | null>(
    initial?.revision ?? null,
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [saved, setSaved] = useState(false);
  const previewUrls = useRef(new Set<string>());

  useEffect(() => {
    const urls = previewUrls.current;
    return () => {
      for (const url of urls) URL.revokeObjectURL(url);
      urls.clear();
    };
  }, []);

  function revokePreview(url: string | null): void {
    if (url && previewUrls.current.delete(url)) URL.revokeObjectURL(url);
  }

  function rememberPreview(file: File): string {
    const url = URL.createObjectURL(file);
    previewUrls.current.add(url);
    return url;
  }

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

  function setSharedField(
    key: "displayName" | "contactEmail" | "contactPhone" | "serviceAddress",
    value: string,
  ) {
    setFields((previous) => ({ ...previous, [key]: value }));
    setSaved(false);
    setFormError(null);
    clearError(key);
  }

  function patchService(
    clientKey: string,
    patch: Partial<ServiceFormState>,
  ) {
    setServices((previous) =>
      previous.map((service) =>
        service.clientKey === clientKey
          ? { ...service, ...patch }
          : service,
      ),
    );
    setSaved(false);
    setFormError(null);
  }

  function setServiceField<K extends keyof ServiceFormState>(
    clientKey: string,
    key: K,
    value: ServiceFormState[K],
  ) {
    patchService(clientKey, { [key]: value });
    clearError(`${clientKey}.${String(key)}`);
  }

  function updateWindow(
    clientKey: string,
    dayType: keyof Availability,
    patch: Partial<TimeWindow>,
  ) {
    const service = services.find((item) => item.clientKey === clientKey);
    if (!service) return;
    patchService(clientKey, {
      availability: {
        ...service.availability,
        [dayType]: { ...service.availability[dayType], ...patch },
      },
    });
    clearError(`${clientKey}.availability`);
  }

  function handleCategoryChange(clientKey: string, value: CategoryId) {
    const service = services.find((item) => item.clientKey === clientKey);
    if (!service) return;
    patchService(clientKey, {
      category: value,
      serviceTitle:
        service.serviceTitle ||
        (value !== "other" ? categoryLabel(locale, value) : ""),
    });
    clearError(
      `${clientKey}.category`,
      `${clientKey}.serviceTitle`,
      `${clientKey}.customCategory`,
    );
  }

  function handlePhotoChange(clientKey: string, file: File | null) {
    const service = services.find((item) => item.clientKey === clientKey);
    if (!service) return;
    revokePreview(service.previewUrl);
    patchService(clientKey, {
      photoFile: file,
      previewUrl: file ? rememberPreview(file) : null,
    });
    clearError("photos", `${clientKey}.photo`);
  }

  function addService() {
    if (services.length >= MAX_PROVIDER_SERVICES) {
      setFormError(
        interpolate(t.providerForm.errors.maxServices, {
          count: MAX_PROVIDER_SERVICES,
        }),
      );
      return;
    }
    setServices((previous) => [
      ...previous,
      blankService(crypto.randomUUID()),
    ]);
    setSaved(false);
    setFormError(null);
  }

  function removeService(clientKey: string) {
    if (services.length <= 1) return;
    const service = services.find((item) => item.clientKey === clientKey);
    revokePreview(service?.previewUrl ?? null);
    setServices((previous) =>
      previous.filter((item) => item.clientKey !== clientKey),
    );
    setErrors((previous) =>
      Object.fromEntries(
        Object.entries(previous).filter(
          ([key]) => !key.startsWith(`${clientKey}.`),
        ),
      ),
    );
    setSaved(false);
    setFormError(null);
  }

  function focusFirstInvalid() {
    requestAnimationFrame(() => {
      document
        .querySelector<HTMLElement>('[aria-invalid="true"]')
        ?.focus();
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setFormError(null);
    setSaved(false);

    const nextErrors: Record<string, string> = {};
    const servicePayloads = services.map((service) => {
      const prefix = `${service.clientKey}.`;
      const priceCents = moneyToCents(service.priceCents);
      if (priceCents === null || priceCents < 1 || priceCents > 10_000_000) {
        nextErrors[`${prefix}priceCents`] = t.providerForm.errors.price;
      }
      const radius = Number(service.serviceRadiusKm);
      if (!Number.isInteger(radius) || radius < 1 || radius > 100) {
        nextErrors[`${prefix}serviceRadiusKm`] = t.providerForm.errors.radius;
      }
      if (
        (service.availability.weekday.enabled &&
          !isValidTimeWindow(service.availability.weekday)) ||
        (service.availability.weekend.enabled &&
          !isValidTimeWindow(service.availability.weekend))
      ) {
        nextErrors[`${prefix}availability`] = t.providerForm.errors.timeRange;
      }
      if (!service.currentPhotoUrl && !service.photoFile) {
        nextErrors[`${prefix}photo`] = t.providerForm.errors.photoRequired;
      }
      if (service.photoFile && isInvalidImage(service.photoFile)) {
        nextErrors[`${prefix}photo`] = t.providerForm.errors.photo;
      }
      return {
        clientKey: service.clientKey,
        ...(service.id ? { id: service.id } : {}),
        category: service.category,
        ...(service.category === "other"
          ? { customCategory: service.customCategory.trim() }
          : {}),
        serviceTitle: service.serviceTitle.trim(),
        description: service.description.trim(),
        priceCents: priceCents ?? 0,
        serviceRadiusKm: radius,
        availability: service.availability,
      };
    });
    const payload = {
      revision,
      displayName: fields.displayName.trim(),
      contactEmail: fields.contactEmail.trim(),
      ...(fields.contactPhone.trim()
        ? { contactPhone: fields.contactPhone.trim() }
        : {}),
      serviceAddress: fields.serviceAddress.trim(),
      services: servicePayloads,
    };
    const totalNewPhotoBytes = services.reduce(
      (total, service) => total + (service.photoFile?.size ?? 0),
      0,
    );
    if (totalNewPhotoBytes > MAX_PROFILE_PHOTO_UPLOAD_BYTES) {
      nextErrors.photos = t.providerForm.errors.uploadTooLarge;
    }
    const parsed = providerProfileSchema.safeParse(payload);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        let key = String(issue.path[0] ?? "form");
        if (issue.path[0] === "services" && typeof issue.path[1] === "number") {
          const service = services[issue.path[1]];
          if (service) {
            const field =
              issue.path[2] === "availability"
                ? "availability"
                : String(issue.path[2] ?? "form");
            key = `${service.clientKey}.${field}`;
          }
        }
        if (!nextErrors[key]) {
          nextErrors[key] = t.providerForm.errors.invalid;
        }
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      setFormError(
        nextErrors.photos ?? t.providerForm.errors.invalid,
      );
      setSubmitting(false);
      focusFirstInvalid();
      return;
    }

    setErrors({});
    try {
      const token = await getIdToken();
      const formData = new FormData();
      formData.set(
        "profile",
        JSON.stringify(parsed.success ? parsed.data : payload),
      );
      for (const service of services) {
        if (service.photoFile) {
          formData.append(
            `photo:${service.clientKey}`,
            service.photoFile,
          );
        }
      }
      const result = await apiRequest<{ profile: OwnProviderProfile }>(
        "/api/provider/profile",
        { method: "PUT", token, formData },
      );
      for (const url of previewUrls.current) URL.revokeObjectURL(url);
      previewUrls.current.clear();
      setServices(result.profile.services.map(serviceFromInitial));
      setFields({
        displayName: result.profile.displayName,
        contactEmail: result.profile.contactEmail,
        contactPhone: result.profile.contactPhone ?? "",
        serviceAddress: result.profile.serviceLocation.input,
      });
      setRevision(result.profile.revision);
      setSaved(true);
      void refreshProviderStatus();
      onSaved?.(result.profile);
    } catch (error) {
      let message = t.providerForm.errors.generic;
      if (error instanceof ApiClientError) {
        switch (error.code) {
          case "PROFILE_CONFLICT":
            message = t.providerForm.errors.profileConflict;
            break;
          case "RELOGIN_REQUIRED":
            message = t.auth.reloginBody;
            break;
          case "ADDRESS_NOT_FOUND":
            message = t.providerForm.errors.addressNotFound;
            setErrors({ serviceAddress: message });
            break;
          case "PHOTO_REQUIRED":
            message = t.providerForm.errors.photoRequired;
            break;
          case "INVALID_IMAGE":
          case "IMAGE_TOO_LARGE":
            message = t.providerForm.errors.photo;
            break;
          case "PAYLOAD_TOO_LARGE":
            message = t.providerForm.errors.uploadTooLarge;
            break;
          case "INVALID_INPUT":
            message = t.providerForm.errors.invalid;
            break;
          default:
            message = t.providerForm.errors.generic;
        }
        const key = serviceFieldKey(services, error.field);
        if (key) {
          setErrors({ [key]: message });
          focusFirstInvalid();
        }
      }
      setFormError(message);
    } finally {
      setSubmitting(false);
    }
  }

  const editing = revision !== null;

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
            <Link href="/service-requests" className="btn btn-secondary">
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
          <legend>{t.providerForm.sectionProfile}</legend>
          <p className="form-section-hint">
            {t.providerForm.sectionProfileHint}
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
                  setSharedField("displayName", event.target.value)
                }
                aria-invalid={Boolean(errors.displayName) || undefined}
                aria-errormessage={
                  errors.displayName ? "provider-display-name-error" : undefined
                }
              />
              {errors.displayName && (
                <span
                  className="field-error"
                  id="provider-display-name-error"
                >
                  {errors.displayName}
                </span>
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
                onChange={(event) => {
                  setFields((previous) => ({
                    ...previous,
                    contactEmail: event.target.value,
                  }));
                  setSaved(false);
                  setFormError(null);
                  clearError("contactEmail");
                }}
                aria-invalid={Boolean(errors.contactEmail) || undefined}
                aria-errormessage={
                  errors.contactEmail
                    ? "provider-contact-email-error"
                    : undefined
                }
              />
              {errors.contactEmail && (
                <span
                  className="field-error"
                  id="provider-contact-email-error"
                >
                  {errors.contactEmail}
                </span>
              )}
            </div>
            <div className="field">
              <label className="label" htmlFor="provider-contact-phone">
                {t.providerForm.contactPhone}
              </label>
              <input
                id="provider-contact-phone"
                name="contactPhone"
                className="input"
                type="tel"
                autoComplete="tel"
                inputMode="tel"
                maxLength={30}
                value={fields.contactPhone}
                onChange={(event) =>
                  setSharedField("contactPhone", event.target.value)
                }
                aria-describedby="provider-contact-phone-help"
                aria-invalid={Boolean(errors.contactPhone) || undefined}
                aria-errormessage={
                  errors.contactPhone
                    ? "provider-contact-phone-error"
                    : undefined
                }
              />
              <span className="help" id="provider-contact-phone-help">
                {t.providerForm.contactPhoneHelp}
              </span>
              {errors.contactPhone && (
                <span
                  className="field-error"
                  id="provider-contact-phone-error"
                >
                  {errors.contactPhone}
                </span>
              )}
            </div>
          </div>
        </fieldset>

        <fieldset className="form-section">
          <legend>{t.providerForm.sectionArea}</legend>
          <p className="form-section-hint">{t.providerForm.sectionAreaHint}</p>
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
                setSharedField("serviceAddress", event.target.value)
              }
              aria-describedby="provider-address-help"
              aria-invalid={Boolean(errors.serviceAddress) || undefined}
              aria-errormessage={
                errors.serviceAddress
                  ? "provider-address-error"
                  : undefined
              }
            />
            <span className="help" id="provider-address-help">
              {t.providerForm.addressHelp}
            </span>
            {errors.serviceAddress && (
              <span className="field-error" id="provider-address-error">
                {errors.serviceAddress}
              </span>
            )}
          </div>
        </fieldset>

        <fieldset className="form-section">
          <legend>{t.providerForm.sectionService}</legend>
          <p className="form-section-hint">
            {t.providerForm.sectionServiceHint}
          </p>
          <div className="service-editor-list">
            {services.map((service, index) => {
              const key = service.clientKey;
              const prefix = `service-${index}`;
              const photoSrc = service.previewUrl ?? service.currentPhotoUrl;
              const error = (field: string) => errors[`${key}.${field}`];
              const errorId = (field: string) => `${prefix}-${field}-error`;
              return (
                <fieldset className="service-editor" key={key}>
                  <legend>
                    {interpolate(t.providerForm.serviceCardLabel, {
                      number: index + 1,
                    })}
                  </legend>
                  <div className="form-grid">
                    <div className="field">
                      <label
                        className="label"
                        htmlFor={`${prefix}-category`}
                      >
                        {t.providerForm.category}
                      </label>
                      <select
                        id={`${prefix}-category`}
                        name="category"
                        className="select"
                        value={service.category}
                        onChange={(event) =>
                          handleCategoryChange(
                            key,
                            event.target.value as CategoryId,
                          )
                        }
                        aria-invalid={Boolean(error("category")) || undefined}
                        aria-errormessage={
                          error("category") ? errorId("category") : undefined
                        }
                      >
                        {CATEGORY_IDS.map((category) => (
                          <option key={category} value={category}>
                            {categoryLabel(locale, category)}
                          </option>
                        ))}
                      </select>
                      {error("category") && (
                        <span
                          className="field-error"
                          id={errorId("category")}
                        >
                          {error("category")}
                        </span>
                      )}
                    </div>
                    {service.category === "other" ? (
                      <div className="field">
                        <label
                          className="label"
                          htmlFor={`${prefix}-custom-category`}
                        >
                          {t.providerForm.customCategory}
                        </label>
                        <input
                          id={`${prefix}-custom-category`}
                          name="customCategory"
                          className="input"
                          type="text"
                          maxLength={40}
                          required
                          placeholder={t.providerForm.customCategoryPlaceholder}
                          value={service.customCategory}
                          onChange={(event) =>
                            setServiceField(
                              key,
                              "customCategory",
                              event.target.value,
                            )
                          }
                          aria-invalid={
                            Boolean(error("customCategory")) || undefined
                          }
                          aria-errormessage={
                            error("customCategory")
                              ? errorId("customCategory")
                              : undefined
                          }
                        />
                        {error("customCategory") && (
                          <span
                            className="field-error"
                            id={errorId("customCategory")}
                          >
                            {error("customCategory")}
                          </span>
                        )}
                      </div>
                    ) : (
                      <div className="field form-field-note" aria-hidden="true">
                        <span className="tag">
                          {categoryLabel(locale, service.category)}
                        </span>
                      </div>
                    )}
                    <div className="field form-span-two">
                      <label className="label" htmlFor={`${prefix}-title`}>
                        {t.providerForm.serviceTitle}
                      </label>
                      <input
                        id={`${prefix}-title`}
                        name="serviceTitle"
                        className="input"
                        type="text"
                        maxLength={80}
                        required
                        placeholder={t.providerForm.serviceTitlePlaceholder}
                        value={service.serviceTitle}
                        onChange={(event) =>
                          setServiceField(
                            key,
                            "serviceTitle",
                            event.target.value,
                          )
                        }
                        aria-invalid={Boolean(error("serviceTitle")) || undefined}
                        aria-errormessage={
                          error("serviceTitle")
                            ? errorId("serviceTitle")
                            : undefined
                        }
                      />
                      {error("serviceTitle") && (
                        <span
                          className="field-error"
                          id={errorId("serviceTitle")}
                        >
                          {error("serviceTitle")}
                        </span>
                      )}
                    </div>
                    <div className="field form-span-two">
                      <label
                        className="label"
                        htmlFor={`${prefix}-description`}
                      >
                        {t.providerForm.description}
                      </label>
                      <textarea
                        id={`${prefix}-description`}
                        name="description"
                        className="textarea"
                        minLength={10}
                        maxLength={600}
                        required
                        value={service.description}
                        onChange={(event) =>
                          setServiceField(
                            key,
                            "description",
                            event.target.value,
                          )
                        }
                        aria-describedby={`${prefix}-description-help`}
                        aria-invalid={Boolean(error("description")) || undefined}
                        aria-errormessage={
                          error("description")
                            ? errorId("description")
                            : undefined
                        }
                      />
                      <span className="help" id={`${prefix}-description-help`}>
                        {t.providerForm.descriptionHelp}
                      </span>
                      {error("description") && (
                        <span
                          className="field-error"
                          id={errorId("description")}
                        >
                          {error("description")}
                        </span>
                      )}
                    </div>
                    <div className="field">
                      <label className="label" htmlFor={`${prefix}-price`}>
                        {t.providerForm.price}
                      </label>
                      <input
                        id={`${prefix}-price`}
                        name="priceCents"
                        className="input"
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        required
                        value={service.priceCents}
                        onChange={(event) =>
                          setServiceField(key, "priceCents", event.target.value)
                        }
                        aria-describedby={`${prefix}-price-help`}
                        aria-invalid={Boolean(error("priceCents")) || undefined}
                        aria-errormessage={
                          error("priceCents")
                            ? errorId("priceCents")
                            : undefined
                        }
                      />
                      <span className="help" id={`${prefix}-price-help`}>
                        {t.providerForm.priceHelp}
                      </span>
                      {error("priceCents") && (
                        <span
                          className="field-error"
                          id={errorId("priceCents")}
                        >
                          {error("priceCents")}
                        </span>
                      )}
                    </div>
                    <div className="field">
                      <label className="label" htmlFor={`${prefix}-radius`}>
                        {t.providerForm.serviceRadius}
                      </label>
                      <input
                        id={`${prefix}-radius`}
                        name="serviceRadiusKm"
                        className="input"
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={100}
                        step={1}
                        required
                        value={service.serviceRadiusKm}
                        onChange={(event) =>
                          setServiceField(
                            key,
                            "serviceRadiusKm",
                            event.target.value,
                          )
                        }
                        aria-describedby={`${prefix}-radius-help`}
                        aria-invalid={
                          Boolean(error("serviceRadiusKm")) || undefined
                        }
                        aria-errormessage={
                          error("serviceRadiusKm")
                            ? errorId("serviceRadiusKm")
                            : undefined
                        }
                      />
                      <span className="help" id={`${prefix}-radius-help`}>
                        {t.providerForm.serviceRadiusHelp}
                      </span>
                      {error("serviceRadiusKm") && (
                        <span
                          className="field-error"
                          id={errorId("serviceRadiusKm")}
                        >
                          {error("serviceRadiusKm")}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="service-editor-block">
                    <h3 className="service-editor-subtitle">
                      {t.providerForm.photo}
                    </h3>
                    <p className="help">{t.providerForm.photoHelp}</p>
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
                        <label
                          className="btn btn-secondary photo-button"
                          htmlFor={`${prefix}-photo`}
                        >
                          {photoSrc
                            ? t.providerForm.photoChange
                            : t.providerForm.photo}
                          <input
                            id={`${prefix}-photo`}
                            name={`photo-${index}`}
                            className="visually-hidden"
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            onChange={(event) =>
                              handlePhotoChange(
                                key,
                                event.target.files?.[0] ?? null,
                              )
                            }
                            aria-invalid={
                              Boolean(error("photo")) || undefined
                            }
                            aria-errormessage={
                              error("photo") ? errorId("photo") : undefined
                            }
                          />
                        </label>
                        <span className="help">
                          {service.photoFile?.name ?? t.providerForm.photoHelp}
                        </span>
                        {error("photo") && (
                          <span
                            className="field-error"
                            id={errorId("photo")}
                          >
                            {error("photo")}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <fieldset className="service-editor-block service-hours">
                    <legend className="service-editor-subtitle">
                      {t.providerForm.sectionHours}
                    </legend>
                    <p className="help">{t.providerForm.hoursHint}</p>
                    <div className="availability-grid">
                      {(["weekday", "weekend"] as Array<keyof Availability>).map(
                        (dayType) => {
                          const window = service.availability[dayType];
                          const title =
                            dayType === "weekday"
                              ? t.providerForm.weekday
                              : t.providerForm.weekend;
                          return (
                            <fieldset
                              className="availability-card"
                              key={dayType}
                            >
                              <legend>{title}</legend>
                              <label
                                className="checkbox-row"
                                htmlFor={`${prefix}-${dayType}-enabled`}
                              >
                                <input
                                  id={`${prefix}-${dayType}-enabled`}
                                  name={`${dayType}Enabled`}
                                  type="checkbox"
                                  checked={window.enabled}
                                  onChange={(event) =>
                                    updateWindow(key, dayType, {
                                      enabled: event.target.checked,
                                    })
                                  }
                                />
                                <span>{t.providerForm.available}</span>
                              </label>
                              <div className="time-row">
                                <div className="field">
                                  <label
                                    className="label"
                                    htmlFor={`${prefix}-${dayType}-start`}
                                  >
                                    {t.providerForm.start}
                                  </label>
                                  <input
                                    id={`${prefix}-${dayType}-start`}
                                    name={`${dayType}Start`}
                                    className="input"
                                    type="time"
                                    required={window.enabled}
                                    value={window.start}
                                    onChange={(event) =>
                                      updateWindow(key, dayType, {
                                        start: event.target.value,
                                      })
                                    }
                                    aria-invalid={
                                      Boolean(error("availability")) ||
                                      undefined
                                    }
                                    aria-errormessage={
                                      error("availability")
                                        ? errorId("availability")
                                        : undefined
                                    }
                                  />
                                </div>
                                <div className="field">
                                  <label
                                    className="label"
                                    htmlFor={`${prefix}-${dayType}-end`}
                                  >
                                    {t.providerForm.end}
                                  </label>
                                  <input
                                    id={`${prefix}-${dayType}-end`}
                                    name={`${dayType}End`}
                                    className="input"
                                    type="time"
                                    required={window.enabled}
                                    value={window.end}
                                    onChange={(event) =>
                                      updateWindow(key, dayType, {
                                        end: event.target.value,
                                      })
                                    }
                                    aria-invalid={
                                      Boolean(error("availability")) ||
                                      undefined
                                    }
                                    aria-errormessage={
                                      error("availability")
                                        ? errorId("availability")
                                        : undefined
                                    }
                                  />
                                </div>
                              </div>
                            </fieldset>
                          );
                        },
                      )}
                    </div>
                    {error("availability") && (
                      <span
                        className="field-error"
                        id={errorId("availability")}
                      >
                        {error("availability")}
                      </span>
                    )}
                  </fieldset>

                  <div className="service-editor-actions">
                    <button
                      type="button"
                      className="btn btn-secondary service-remove"
                      onClick={() => removeService(key)}
                      disabled={services.length === 1}
                      aria-label={interpolate(t.providerForm.removeServiceLabel, {
                        number: index + 1,
                      })}
                    >
                      {t.providerForm.removeService}
                    </button>
                  </div>
                </fieldset>
              );
            })}
          </div>
          <div className="service-add-row">
            <button
              type="button"
              id="provider-add-service"
              className="btn btn-secondary"
              onClick={addService}
              disabled={services.length >= MAX_PROVIDER_SERVICES}
            >
              {t.providerForm.addService}
            </button>
          </div>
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
