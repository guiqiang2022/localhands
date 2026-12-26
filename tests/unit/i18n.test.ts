import { describe, expect, it } from "vitest";
import {
  formatDistanceKm,
  formatMoney,
  interpolate,
} from "@/lib/i18n/format";
import { resolveLocale } from "@/lib/i18n/resolve-locale";
import { en } from "@/messages/en";
import { zh } from "@/messages/zh";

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

describe("provider request wording", () => {
  it("uses your-confirmation and requests language only for the provider view", () => {
    expect(zh.dashboard.status.pending).toBe("等待提供者确认");
    expect(zh.dashboard.status.providerPending).toBe("等待你的确认");
    expect(en.dashboard.status.providerPending).toBe(
      "Waiting for your confirmation",
    );
    expect(zh.dashboard.providerTab).toBe("收到的请求");
    expect(zh.providerForm.goToBookings).toBe("查看收到的请求");
  });
});

describe("Facebook wording", () => {
  it("names Facebook in sign-in and review-sharing copy for both locales", () => {
    expect(en.auth.introWithFacebook).toContain("Facebook");
    expect(zh.auth.introWithFacebook).toContain("Facebook");
    expect(zh.auth.facebook).toBe("使用 Facebook 继续");
    expect(zh.review.shareToFacebook).toBe("同时分享到 Facebook");
    expect(zh.review.shareHint).toContain("Facebook");
  });
});

describe("service hub wording", () => {
  it("names the service hub and states that travel time is included", () => {
    expect(zh.providerForm.sectionArea).toBe("我的服务中心");
    expect(zh.providerForm.sectionAreaHint).toContain("我的服务中心");
    expect(zh.providerForm.sectionAreaHint).toContain(
      "服务费包含交通时间，不额外收费",
    );
    expect(en.providerForm.sectionArea).toBe("My service hub");
    expect(en.providerForm.sectionAreaHint).toContain(
      "Service fees include travel time; there is no extra travel charge.",
    );
    expect(zh.providerForm.contactPhone).toBe("联系电话（可选）");
    expect(en.providerForm.contactPhone).toBe("Contact phone (optional)");
  });
});
