import { validateReviewInput } from "@/lib/domain/validation";
import { requireUser } from "@/lib/server/auth";
import { ApiError, jsonError } from "@/lib/server/http";
import { readFormDataBounded } from "@/lib/server/multipart";
import {
  assertReviewEligible,
  createReview,
} from "@/lib/server/reviews";
import {
  deleteImage,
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
    await assertReviewEligible(actor.uid, bookingId);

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

    const files = form.getAll("photos").filter(looksLikeFile);
    if (files.length > 3) {
      throw new ApiError("INVALID_INPUT", 400, "photos");
    }

    const prepared: Array<{
      bytes: Uint8Array;
      contentType: ImageMimeType;
    }> = [];
    for (const file of files) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const contentType = validateImageBytes(bytes, file.type, "photos");
      prepared.push({ bytes, contentType });
    }

    for (const photo of prepared) {
      const path = reviewPhotoPath(bookingId, photo.contentType);
      await saveImage(path, photo.bytes, photo.contentType);
      uploadedPaths.push(path);
    }

    await createReview(actor.uid, bookingId, {
      rating: validated.rating,
      comment: validated.comment,
      photoPaths: uploadedPaths,
    });
    return Response.json({ ok: true }, { status: 201 });
  } catch (error) {
    await Promise.allSettled(uploadedPaths.map((path) => deleteImage(path)));
    return jsonError(error);
  }
}
