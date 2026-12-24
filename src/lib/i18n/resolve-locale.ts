import type { Locale } from "@/lib/domain/types";

export const LOCALE_COOKIE = "lh_locale";

interface WeightedLanguage {
  tag: string;
  weight: number;
  order: number;
}

function parseAcceptLanguage(header: string): WeightedLanguage[] {
  return header
    .split(",")
    .map((part, order) => {
      const [rawTag, ...params] = part.trim().split(";");
      let weight = 1;
      for (const param of params) {
        const [key, rawValue] = param.trim().split("=");
        if (key?.toLowerCase() === "q") {
          const parsed = Number(rawValue);
          weight = Number.isFinite(parsed) ? parsed : 0;
        }
      }
      return { tag: rawTag.trim().toLowerCase(), weight, order };
    })
    .filter((entry) => entry.tag.length > 0 && entry.weight > 0)
    .sort((a, b) => b.weight - a.weight || a.order - b.order);
}

export function resolveLocale(
  cookieValue: string | null | undefined,
  acceptLanguage: string | null | undefined,
): Locale {
  const cookie = cookieValue?.trim().toLowerCase();
  if (cookie === "zh" || cookie === "en") return cookie;
  if (!acceptLanguage) return "en";

  for (const { tag } of parseAcceptLanguage(acceptLanguage)) {
    if (tag === "zh" || tag.startsWith("zh-")) return "zh";
    if (tag === "en" || tag.startsWith("en-")) return "en";
  }
  return "en";
}
