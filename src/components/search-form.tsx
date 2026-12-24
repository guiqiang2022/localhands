"use client";

import { useId } from "react";
import { interpolate } from "@/lib/i18n/format";
import { useI18n } from "./i18n-provider";

const RADIUS_OPTIONS = [5, 10, 25, 50, 100];

export function SearchForm({
  initial,
  variant = "hero",
}: {
  initial?: {
    address?: string;
    radiusKm?: string | number;
    q?: string;
  };
  variant?: "hero" | "page";
}) {
  const { t } = useI18n();
  const baseId = useId().replaceAll(":", "");
  const addressId = `search-address-${baseId}`;
  const addressHelpId = `search-address-help-${baseId}`;
  const radiusId = `search-radius-${baseId}`;
  const radiusListId = `search-radius-list-${baseId}`;
  const keywordId = `search-keyword-${baseId}`;
  const keywordHelpId = `search-keyword-help-${baseId}`;
  const initialRadius = String(initial?.radiusKm ?? "10");
  const radiusOptions = RADIUS_OPTIONS.includes(Number(initialRadius))
    ? RADIUS_OPTIONS
    : [...RADIUS_OPTIONS, Number(initialRadius)].filter(
        (value) => Number.isFinite(value) && value > 0,
      );

  return (
    <search>
      <form
        action="/search"
        method="get"
        className={`search-form search-form-${variant}`}
        aria-label={t.search.formLabel}
      >
        <div className="search-field search-field-address">
          <label className="label" htmlFor={addressId}>
            {t.search.addressLabel}
          </label>
          <input
            id={addressId}
            name="address"
            type="text"
            className="input"
            defaultValue={initial?.address ?? ""}
            placeholder={t.search.addressPlaceholder}
            autoComplete="street-address"
            autoCapitalize="words"
            autoCorrect="off"
            spellCheck={false}
            aria-describedby={addressHelpId}
            required
          />
          <span className="help" id={addressHelpId}>
            {t.search.addressHelp}
          </span>
        </div>
        <div className="search-field search-field-radius">
          <label className="label" htmlFor={radiusId}>
            {t.search.radiusLabel}
          </label>
          <input
            id={radiusId}
            name="radiusKm"
            type="number"
            className="input"
            defaultValue={initialRadius}
            min={1}
            max={100}
            step={1}
            inputMode="numeric"
            list={radiusListId}
            required
          />
          <datalist id={radiusListId}>
            {radiusOptions.map((value) => (
              <option key={value} value={value}>
                {interpolate(t.search.kmValue, { km: value })}
              </option>
            ))}
          </datalist>
        </div>
        <div className="search-field search-field-keyword">
          <label className="label" htmlFor={keywordId}>
            {t.search.keywordLabel}
          </label>
          <input
            id={keywordId}
            name="q"
            type="search"
            className="input"
            defaultValue={initial?.q ?? ""}
            placeholder={t.search.keywordPlaceholder}
            autoComplete="off"
            autoCorrect="off"
            aria-describedby={keywordHelpId}
          />
          <span className="help" id={keywordHelpId}>
            {t.search.keywordHelp}
          </span>
        </div>
        <button type="submit" className="btn btn-primary search-submit">
          <svg
            viewBox="0 0 24 24"
            width="20"
            height="20"
            aria-hidden="true"
            focusable="false"
          >
            <circle
              cx="10.5"
              cy="10.5"
              r="6.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
            />
            <path
              d="m15.5 15.5 5 5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          </svg>
          {t.search.submit}
        </button>
      </form>
    </search>
  );
}
