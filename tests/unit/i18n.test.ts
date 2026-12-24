import { describe, expect, it } from "vitest";
import {
  formatDistanceKm,
  formatMoney,
  interpolate,
} from "@/lib/i18n/format";
import { resolveLocale } from "@/lib/i18n/resolve-locale";

describe("resolveLocale", () => {
  it("uses an explicit valid cookie over the browser language", () => {
    expect(resolveLocale("zh", "en-CA,en;q=0.9")).toBe("zh");
    expect(resolveLocale("en", "zh-CN,zh;q=0.9")).toBe("en");
    expect(resolveLocale("fr", "zh-CN,zh;q=0.9")).toBe("zh");
  });

  it("auto-selects the highest-weighted supported browser language", () => {
    expect(resolveLocale(undefined, "zh-CN,zh;q=0.9,en;q=0.8")).toBe("zh");
    expect(resolveLocale(undefined, "zh-TW,zh;q=0.9,en;q=0.8")).toBe("zh");
    expect(resolveLocale(undefined, "en-CA,en;q=0.9,zh;q=0.8")).toBe("en");
    expect(resolveLocale(undefined, "en;q=0.5,zh-CN;q=0.9")).toBe("zh");
    expect(resolveLocale(undefined, "fr-FR,fr;q=0.9,zh-CN;q=0.8")).toBe("zh");
  });

  it("falls back to English for missing, unknown, or malformed headers", () => {
    expect(resolveLocale(undefined, null)).toBe("en");
    expect(resolveLocale(undefined, "fr-CA")).toBe("en");
    expect(resolveLocale(undefined, "de-DE,de;q=0.9")).toBe("en");
    expect(resolveLocale(undefined, ";;;q=oops")).toBe("en");
  });
});

describe("locale formatting helpers", () => {
  it("formats money and distances by locale", () => {
    expect(formatMoney(5500, "CAD", "en")).toContain("55.00");
    expect(formatMoney(5500, "CAD", "zh")).toContain("55.00");
    expect(formatDistanceKm(1.234, "en")).toBe("1.2 km");
    expect(formatDistanceKm(1.234, "zh")).toBe("1.2 公里");
    expect(formatDistanceKm(0.05, "en")).toBe("<0.1 km");
    expect(formatDistanceKm(0.05, "zh")).toBe("<0.1 公里");
  });

  it("interpolates named placeholders without evaluating content", () => {
    expect(interpolate("Hi {name}, {count} left", { name: "A", count: 2 })).toBe(
      "Hi A, 2 left",
    );
    expect(interpolate("Missing {value}", {})).toBe("Missing {value}");
  });
});
