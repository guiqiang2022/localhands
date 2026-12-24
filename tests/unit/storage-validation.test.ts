import { describe, expect, it } from "vitest";
import {
  MAX_IMAGE_BYTES,
  providerWorkPath,
  validateImageBytes,
} from "@/lib/server/storage";
import { tinyPngBytes } from "../fixtures/tiny-png";

describe("server image validation", () => {
  it("accepts a valid png and derives a content-addressed extension from bytes", () => {
    expect(validateImageBytes(tinyPngBytes(), "image/png")).toBe("image/png");
    expect(
      providerWorkPath("user_123", "image/png"),
    ).toMatch(/^providers\/user_123\/work\/[0-9a-f-]+\.png$/);
  });

  it("rejects bytes larger than five MiB", () => {
    const big = new Uint8Array(MAX_IMAGE_BYTES + 1);
    big.set(tinyPngBytes().subarray(0, 8));
    expect(() => validateImageBytes(big, "image/png")).toThrowError(
      expect.objectContaining({ code: "IMAGE_TOO_LARGE", field: "photo" }),
    );
  });

  it("rejects a declared type that does not match the bytes", () => {
    expect(() =>
      validateImageBytes(tinyPngBytes(), "image/jpeg", "photos"),
    ).toThrowError(
      expect.objectContaining({ code: "INVALID_IMAGE", field: "photos" }),
    );
  });
});
