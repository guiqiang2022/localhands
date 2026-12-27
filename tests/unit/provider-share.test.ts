import { describe, expect, it } from "vitest";
import {
  buildProviderPublicUrl,
  buildWhatsAppShareUrl,
  buildXShareUrl,
} from "@/lib/provider-share";

describe("provider page share links", () => {
  it("builds a clean public page URL without private query data", () => {
    expect(
      buildProviderPublicUrl("https://localhands.app/", "provider-1"),
    ).toBe("https://localhands.app/providers/provider-1");
    expect(
      buildProviderPublicUrl(
        "http://127.0.0.1:3000",
        "provider & id",
      ),
    ).toBe(
      "http://127.0.0.1:3000/providers/provider%20%26%20id",
    );
  });

  it("includes the page and message in a WhatsApp share text", () => {
    const publicUrl = "https://localhands.app/providers/provider-1";
    const message = "Find my services on LocalHands";
    const shareUrl = buildWhatsAppShareUrl(publicUrl, message);
    const parsed = new URL(shareUrl);
    expect(parsed.origin).toBe("https://wa.me");
    expect(parsed.pathname).toBe("/");
    expect(parsed.searchParams.get("text")).toBe(`${message} ${publicUrl}`);
  });

  it("separates the message and URL for an X share intent", () => {
    const publicUrl =
      "https://localhands.app/providers/provider-1?service=clean";
    const message = "Find my services on LocalHands";
    const shareUrl = buildXShareUrl(publicUrl, message);
    const parsed = new URL(shareUrl);
    expect(`${parsed.origin}${parsed.pathname}`).toBe(
      "https://x.com/intent/post",
    );
    expect(parsed.searchParams.get("text")).toBe(message);
    expect(parsed.searchParams.get("url")).toBe(publicUrl);
  });
});
