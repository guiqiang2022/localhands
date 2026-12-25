import sharp from "sharp";
import { ApiError } from "./http";
import { validateImageBytes } from "./storage";

export const MAX_STORED_IMAGE_BYTES = 1024 * 1024;

const MAX_PUBLIC_DIMENSION = 2048;
const WEBP_QUALITIES = [82, 70, 58, 46];

export async function compressImageForStorage(
  bytes: Uint8Array,
  declaredType: string | undefined,
  field = "photos",
): Promise<{ bytes: Buffer; contentType: "image/webp" }> {
  validateImageBytes(bytes, declaredType, field);
  try {
    let maxDimension = MAX_PUBLIC_DIMENSION;
    while (maxDimension >= 64) {
      for (const quality of WEBP_QUALITIES) {
        const output = await sharp(Buffer.from(bytes), { failOn: "error" })
          .rotate()
          .resize({
            width: maxDimension,
            height: maxDimension,
            fit: "inside",
            withoutEnlargement: true,
          })
          .webp({ quality, effort: 4 })
          .toBuffer();
        if (output.length <= MAX_STORED_IMAGE_BYTES) {
          return { bytes: output, contentType: "image/webp" };
        }
      }
      maxDimension = Math.floor(maxDimension * 0.75);
    }
    throw new ApiError("IMAGE_TOO_LARGE", 400, field);
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError("INVALID_IMAGE", 400, field);
  }
}
