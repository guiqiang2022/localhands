import { randomUUID } from "node:crypto";
import { detectImageType, type ImageMimeType } from "@/lib/domain/image";
import { getAdminStorage } from "./firebase-admin";
import { ApiError } from "./http";

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const EXTENSIONS: Record<ImageMimeType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export function validateImageBytes(
  bytes: Uint8Array,
  declaredType?: string,
  field = "photo",
): ImageMimeType {
  if (bytes.length === 0) {
    throw new ApiError("INVALID_IMAGE", 400, field);
  }
  if (bytes.length > MAX_IMAGE_BYTES) {
    throw new ApiError("IMAGE_TOO_LARGE", 400, field);
  }
  const actual = detectImageType(bytes);
  if (
    !actual ||
    (declaredType &&
      declaredType !== actual &&
      declaredType !== "application/octet-stream")
  ) {
    throw new ApiError("INVALID_IMAGE", 400, field);
  }
  return actual;
}

export function providerWorkPath(uid: string, contentType: ImageMimeType): string {
  return `providers/${uid}/work/${randomUUID()}.${EXTENSIONS[contentType]}`;
}

export function bookingPhotoPath(
  bookingId: string,
  contentType: ImageMimeType,
): string {
  return `bookings/${bookingId}/${randomUUID()}.${EXTENSIONS[contentType]}`;
}

export function quoteRequestPhotoPath(
  requestId: string,
  contentType: ImageMimeType,
): string {
  return `quote-requests/${requestId}/${randomUUID()}.${EXTENSIONS[contentType]}`;
}

export function reviewPhotoPath(
  bookingId: string,
  contentType: ImageMimeType,
): string {
  return `reviews/${bookingId}/${randomUUID()}.${EXTENSIONS[contentType]}`;
}

export function imageUrlForPath(path: string): string {
  return `/api/images/${path}`;
}

export async function saveImage(
  path: string,
  bytes: Uint8Array,
  contentType: string,
): Promise<void> {
  await getAdminStorage()
    .bucket()
    .file(path)
    .save(Buffer.from(bytes), {
      resumable: false,
      contentType,
      metadata: {
        cacheControl: "public, max-age=31536000, immutable",
      },
    });
}

export async function readImage(
  path: string,
): Promise<{ bytes: Buffer; contentType: string } | null> {
  const file = getAdminStorage().bucket().file(path);
  const [exists] = await file.exists();
  if (!exists) return null;
  const [metadata] = await file.getMetadata();
  const [bytes] = await file.download();
  return {
    bytes,
    contentType: metadata.contentType ?? "application/octet-stream",
  };
}

export async function deleteImage(path: string): Promise<void> {
  try {
    await getAdminStorage().bucket().file(path).delete();
  } catch (error) {
    const code = (error as { code?: number | string }).code;
    if (code !== 404 && code !== "404") throw error;
  }
}
