import type { Locale } from "@/lib/domain/types";

function intlLocale(locale: Locale): string {
  return locale === "zh" ? "zh-CN" : "en-CA";
}

export function formatMoney(
  cents: number,
  currency: string,
  locale: Locale,
): string {
  return new Intl.NumberFormat(intlLocale(locale), {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
  }).format(cents / 100);
}

export function formatDistanceKm(km: number, locale: Locale): string {
  const unit = locale === "zh" ? "公里" : "km";
  if (km < 0.1) return `<0.1 ${unit}`;
  return `${km.toFixed(1)} ${unit}`;
}

export function interpolate(
  template: string,
  values: Record<string, string | number>,
): string {
  return template.replace(/\{(\w+)\}/g, (placeholder, key: string) =>
    key in values ? String(values[key]) : placeholder,
  );
}

export function formatCalendarDate(
  date: string,
  locale: Locale,
  options: Intl.DateTimeFormatOptions = {
    weekday: "long",
    month: "long",
    day: "numeric",
  },
): string {
  return new Intl.DateTimeFormat(intlLocale(locale), {
    ...options,
    timeZone: "UTC",
  }).format(new Date(`${date}T12:00:00Z`));
}
