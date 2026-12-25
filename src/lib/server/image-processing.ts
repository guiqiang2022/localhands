import sharp from "sharp";
import { ApiError } from "./http";
import { validateImageBytes } from "./storage";

export const MAX_STORED_IMAGE_BYTES = 1024 * 1024;
export const MAX_INPUT_PIXELS = 40_000_000;

const MAX_PUBLIC_DIMENSION = 2048;
const MIN_PUBLIC_DIMENSION = 64;
const WEBP_QUALITIES = [82, 70, 58, 46];

type RawImage = {
  data: Buffer;
  width: number;
  height: number;
  channels: 1 | 2 | 3 | 4;
};

function rawOptions(image: RawImage) {
  return {
    raw: {
      width: image.width,
      height: image.height,
      channels: image.channels,
    },
  };
}

export async function compressImageForStorage(
  bytes: Uint8Array,
  declaredType: string | undefined,
  field = "photos",
): Promise<{ bytes: Buffer; contentType: "image/webp" }> {
  validateImageBytes(bytes, declaredType, field);
  try {
    const decoded = await sharp(Buffer.from(bytes), {
      failOn: "error",
      limitInputPixels: MAX_INPUT_PIXELS,
      sequentialRead: true,
    })
      .rotate()
      .resize({
        width: MAX_PUBLIC_DIMENSION,
        height: MAX_PUBLIC_DIMENSION,
        fit: "inside",
        withoutEnlargement: true,
      })
      .raw()
      .toBuffer({ resolveWithObject: true });
    let image: RawImage = {
      data: decoded.data,
      width: decoded.info.width,
      height: decoded.info.height,
      channels: decoded.info.channels as RawImage["channels"],
    };
    let maxDimension = Math.max(image.width, image.height);

    while (true) {
      for (const quality of WEBP_QUALITIES) {
        const output = await sharp(image.data, rawOptions(image))
          .webp({ quality, effort: 4 })
          .toBuffer();
        if (output.length <= MAX_STORED_IMAGE_BYTES) {
          return { bytes: output, contentType: "image/webp" };
        }
      }
      if (maxDimension <= MIN_PUBLIC_DIMENSION) break;
      const nextDimension = Math.max(
        MIN_PUBLIC_DIMENSION,
        Math.floor(maxDimension * 0.75),
      );
      if (nextDimension >= maxDimension) break;
      const resized = await sharp(image.data, rawOptions(image))
        .resize({
          width: nextDimension,
          height: nextDimension,
          fit: "inside",
          withoutEnlargement: true,
        })
        .raw()
        .toBuffer({ resolveWithObject: true });
      image = {
        data: resized.data,
        width: resized.info.width,
        height: resized.info.height,
        channels: resized.info.channels as RawImage["channels"],
      };
      maxDimension = nextDimension;
    }
    throw new ApiError("IMAGE_TOO_LARGE", 400, field);
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError("INVALID_IMAGE", 400, field);
  }
}
