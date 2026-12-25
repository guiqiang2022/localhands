import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { sanitizePublicImage } from "@/lib/server/image-processing";

describe("sanitizePublicImage", () => {
  it("auto-rotates a JPEG and removes EXIF metadata from the public bytes", async () => {
    const original = await sharp({
      create: {
        width: 40,
        height: 20,
        channels: 3,
        background: { r: 200, g: 60, b: 40 },
      },
    })
      .jpeg()
      .withMetadata({
        orientation: 6,
        exif: { IFD0: { ImageDescription: "secret-location" } },
      })
      .toBuffer();
    const before = await sharp(original).metadata();
    expect(before.exif).toBeTruthy();
    expect(before.orientation).toBe(6);

    const result = await sanitizePublicImage(original, "image/jpeg", "photos");
    const after = await sharp(result.bytes).metadata();
    expect(result.contentType).toBe("image/jpeg");
    expect(after.format).toBe("jpeg");
    expect(after.exif).toBeUndefined();
    expect(after.orientation ?? 1).toBe(1);
    expect(after.width).toBe(20);
    expect(after.height).toBe(40);
  });

  it("re-encodes a transparent PNG without changing its public format", async () => {
    const original = await sharp({
      create: {
        width: 24,
        height: 16,
        channels: 4,
        background: { r: 30, g: 90, b: 180, alpha: 0.5 },
      },
    })
      .png()
      .toBuffer();

    const result = await sanitizePublicImage(original, "image/png", "photos");
    const after = await sharp(result.bytes).metadata();
    expect(result.contentType).toBe("image/png");
    expect(after.format).toBe("png");
    expect(after.channels).toBe(4);
    expect(await sharp(result.bytes).raw().toBuffer()).not.toHaveLength(0);
  });

  it("scales a very wide public image to fit the 2048px boundary", async () => {
    const original = await sharp({
      create: {
        width: 2200,
        height: 1100,
        channels: 3,
        background: { r: 20, g: 120, b: 90 },
      },
    })
      .jpeg()
      .toBuffer();

    const result = await sanitizePublicImage(original, "image/jpeg", "photos");
    const after = await sharp(result.bytes).metadata();
    expect(after.width).toBe(2048);
    expect(after.height).toBe(1024);
  });

  it("rejects undecodable and oversized input with field-specific API errors", async () => {
    await expect(
      sanitizePublicImage(new Uint8Array([1, 2, 3]), "image/jpeg", "photos"),
    ).rejects.toMatchObject({
      code: "INVALID_IMAGE",
      status: 400,
      field: "photos",
    });
    await expect(
      sanitizePublicImage(
        new Uint8Array(5 * 1024 * 1024 + 1),
        "image/jpeg",
        "photo",
      ),
    ).rejects.toMatchObject({
      code: "IMAGE_TOO_LARGE",
      status: 400,
      field: "photo",
    });
  });
});
