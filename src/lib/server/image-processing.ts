import sharp from "sharp";
import type { ImageMimeType } from "@/lib/domain/image";
import { ApiError } from "./http";
import { MAX_IMAGE_BYTES } from "./storage";

const MAX_PUBLIC_DIMENSION = 2048;

export async function sanitizePublicImage(
  bytes: Uint8Array,
  contentType: ImageMimeType,
  field = "photos",
): Promise<{ bytes: Buffer; contentType: ImageMimeType }> {
  if (bytes.length === 0) {
    throw new ApiError("INVALID_IMAGE", 400, field);
  }
  if (bytes.length > MAX_IMAGE_BYTES) {
    throw new ApiError("IMAGE_TOO_LARGE", 400, field);
  }

  try {
    const pipeline = sharp(Buffer.from(bytes), { failOn: "error" })
      .rotate()
      .resize({
        width: MAX_PUBLIC_DIMENSION,
        height: MAX_PUBLIC_DIMENSION,
        fit: "inside",
        withoutEnlargement: true,
      });
    let output: Buffer;
    if (contentType === "image/jpeg") {
      output = await pipeline.jpeg({ quality: 88, mozjpeg: true }).toBuffer();
    } else if (contentType === "image/png") {
      output = await pipeline.png({ compressionLevel: 9 }).toBuffer();
    } else {
      output = await pipeline.webp({ quality: 88 }).toBuffer();
    }
    if (output.length > MAX_IMAGE_BYTES) {
      throw new ApiError("IMAGE_TOO_LARGE", 400, field);
    }
    return { bytes: output, contentType };
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError("INVALID_IMAGE", 400, field);
  }
}
