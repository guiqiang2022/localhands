import { describe, expect, it } from "vitest";
import {
  buildFacebookShareUrl,
  buildPublicReviewUrl,
} from "@/lib/facebook-share";

describe("Facebook review sharing URLs", () => {
  it("builds a canonical public review URL with encoded identifiers", () => {
    const url = buildPublicReviewUrl(
      "https://localhands.app/",
      "provider id?x=1",
      "service#y&z",
    );
    expect(url).toBe(
      "https://localhands.app/providers/provider%20id%3Fx%3D1?service=service%23y%26z#reviews",
    );
  });

  it("accepts a base URL without a trailing slash", () => {
    expect(
      buildPublicReviewUrl(
        "http://127.0.0.1:3000",
        "provider-1",
        "cleaning",
      ),
    ).toBe(
      "http://127.0.0.1:3000/providers/provider-1?service=cleaning#reviews",
    );
  });

  it("round-trips the exact public URL through Facebook sharer", () => {
    const publicUrl = buildPublicReviewUrl(
      "https://localhands.app",
      "provider&1",
      "service#1?share=true",
    );
    const shareUrl = buildFacebookShareUrl(publicUrl);
    const parsed = new URL(shareUrl);
    expect(`${parsed.origin}${parsed.pathname}`).toBe(
      "https://www.facebook.com/sharer/sharer.php",
    );
    expect(parsed.searchParams.get("u")).toBe(publicUrl);
    expect(parsed.hash).toBe("");
  });
});
