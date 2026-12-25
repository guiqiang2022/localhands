import { validateReviewInput } from "@/lib/domain/validation";
import { requireUser } from "@/lib/server/auth";
import { ApiError, jsonError } from "@/lib/server/http";
import { readFormDataBounded } from "@/lib/server/multipart";
import { sanitizePublicImage } from "@/lib/server/image-processing";
import {
  assertReviewEligible,
  createReview,
} from "@/lib/server/reviews";
import {
  deleteImage,
  readImage,
  reviewPhotoPath,
  saveImage,
  validateImageBytes,
} from "@/lib/server/storage";
import type { ImageMimeType } from "@/lib/domain/image";

function looksLikeFile(value: FormDataEntryValue): value is File {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as File).arrayBuffer === "function"
  );
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const uploadedPaths: string[] = [];
  try {
    const actor = await requireUser(request);
    const { id: bookingId } = await context.params;
    const booking = await assertReviewEligible(actor.uid, bookingId);

    const form = await readFormDataBounded(
      request,
      17 * 1024 * 1024,
      "photos",
    );

    const rawRating = form.get("rating");
    const rating =
      typeof rawRating === "string" && rawRating.trim() !== ""
        ? Number(rawRating)
        : Number.NaN;
    const rawComment = form.get("comment");
    const comment = typeof rawComment === "string" ? rawComment : undefined;
    const validated = validateReviewInput({
      rating,
      ...(comment !== undefined ? { comment } : {}),
      photoPaths: [],
    });

    const rawPhotos = form.getAll("photos");
    if (rawPhotos.length > 1 || rawPhotos.some((value) => !looksLikeFile(value))) {
      throw new ApiError("INVALID_INPUT", 400, "photos");
    }
    const files = rawPhotos as File[];

    const prepared: Array<{ bytes: Buffer; contentType: ImageMimeType }> = [];
    for (const file of files) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const contentType = validateImageBytes(bytes, file.type, "photos");
      prepared.push(await sanitizePublicImage(bytes, contentType, "photos"));
    }

    for (const photo of prepared) {
      const path = reviewPhotoPath(bookingId, photo.contentType);
      await saveImage(path, photo.bytes, photo.contentType);
      uploadedPaths.push(path);
    }

    let beforePhotoPath: string | undefined;
    if (uploadedPaths.length > 0 && booking.photoPath) {
      const original = await readImage(booking.photoPath);
      if (original) {
        const originalType = validateImageBytes(
          original.bytes,
          original.contentType,
          "photos",
        );
        const safeBefore = await sanitizePublicImage(
          original.bytes,
          originalType,
          "photos",
        );
        const path = reviewPhotoPath(bookingId, safeBefore.contentType);
        await saveImage(path, safeBefore.bytes, safeBefore.contentType);
        uploadedPaths.push(path);
        beforePhotoPath = path;
      }
    }

    await createReview(actor.uid, bookingId, {
      rating: validated.rating,
      comment: validated.comment,
      photoPaths: uploadedPaths.slice(0, prepared.length),
      ...(beforePhotoPath ? { beforePhotoPath } : {}),
    });
    return Response.json({ ok: true }, { status: 201 });
  } catch (error) {
    await Promise.allSettled(uploadedPaths.map((path) => deleteImage(path)));
    return jsonError(error);
  }
}
