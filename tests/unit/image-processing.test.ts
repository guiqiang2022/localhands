import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  MAX_STORED_IMAGE_BYTES,
  compressImageForStorage,
} from "@/lib/server/image-processing";
import { noisyJpeg, noisyPng } from "../fixtures/noisy-jpeg";

describe("compressImageForStorage", () => {
  it("auto-rotates a JPEG, removes EXIF, and stores it as WebP", async () => {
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

    const result = await compressImageForStorage(
      original,
      "image/jpeg",
      "photos",
    );
    const after = await sharp(result.bytes).metadata();
    expect(result.contentType).toBe("image/webp");
    expect(after.format).toBe("webp");
    expect(after.exif).toBeUndefined();
    expect(after.orientation ?? 1).toBe(1);
    expect(after.width).toBe(20);
    expect(after.height).toBe(40);
  });

  it("keeps a transparent PNG's alpha channel when converting to WebP", async () => {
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

    const result = await compressImageForStorage(original, "image/png", "photos");
    const after = await sharp(result.bytes).metadata();
    expect(result.contentType).toBe("image/webp");
    expect(after.format).toBe("webp");
    expect(after.hasAlpha).toBe(true);
    const { data, info } = await sharp(result.bytes)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    expect(info.channels).toBe(4);
    expect(data[3]).toBeGreaterThan(0);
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

    const result = await compressImageForStorage(
      original,
      "image/jpeg",
      "photos",
    );
    const after = await sharp(result.bytes).metadata();
    expect(after.format).toBe("webp");
    expect(after.width).toBe(2048);
    expect(after.height).toBe(1024);
  });

  it("reduces a noisy image to at most 1 MiB of WebP bytes", async () => {
    const original = await noisyJpeg();
    expect(original.length).toBeGreaterThan(MAX_STORED_IMAGE_BYTES);
    expect(original.length).toBeLessThanOrEqual(5 * 1024 * 1024);

    const result = await compressImageForStorage(
      original,
      "image/jpeg",
      "photo",
    );
    const after = await sharp(result.bytes).metadata();
    expect(result.contentType).toBe("image/webp");
    expect(after.format).toBe("webp");
    expect(result.bytes.length).toBeLessThanOrEqual(MAX_STORED_IMAGE_BYTES);
    expect(Math.max(after.width ?? 0, after.height ?? 0)).toBeLessThanOrEqual(
      2048,
    );
  }, 20_000);

  it(
    "reduces the dimensions of a noisy RGBA PNG that is still over 1 MiB after quality attempts",
    async () => {
      const original = await noisyPng();
      expect(original.length).toBeLessThanOrEqual(5 * 1024 * 1024);
      const result = await compressImageForStorage(
        original,
        "image/png",
        "photos",
      );
      const after = await sharp(result.bytes).metadata();
      expect(result.contentType).toBe("image/webp");
      expect(after.format).toBe("webp");
      expect(after.hasAlpha).toBe(true);
      expect(result.bytes.length).toBeLessThanOrEqual(MAX_STORED_IMAGE_BYTES);
      expect(after.width).toBeLessThan(1280);
    },
    20_000,
  );

  it("rejects an otherwise small file whose decoded dimensions exceed the pixel budget", async () => {
    const huge = await sharp({
      create: {
        width: 8000,
        height: 6000,
        channels: 3,
        background: { r: 250, g: 250, b: 250 },
      },
    })
      .png({ compressionLevel: 9 })
      .toBuffer();
    expect(huge.length).toBeLessThanOrEqual(5 * 1024 * 1024);
    await expect(
      compressImageForStorage(huge, "image/png", "photo"),
    ).rejects.toMatchObject({
      code: "INVALID_IMAGE",
      status: 400,
      field: "photo",
    });
  });

  it("rejects a mismatched declared type, undecodable bytes, and oversized input", async () => {
    const png = await sharp({
      create: {
        width: 4,
        height: 4,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 0.5 },
      },
    })
      .png()
      .toBuffer();
    await expect(
      compressImageForStorage(png, "image/jpeg", "photos"),
    ).rejects.toMatchObject({
      code: "INVALID_IMAGE",
      status: 400,
      field: "photos",
    });
    await expect(
      compressImageForStorage(new Uint8Array([1, 2, 3]), "image/jpeg", "photo"),
    ).rejects.toMatchObject({
      code: "INVALID_IMAGE",
      status: 400,
      field: "photo",
    });
    await expect(
      compressImageForStorage(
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
