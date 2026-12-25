import { getAdminDb } from "@/lib/server/firebase-admin";
import { ApiError, jsonError } from "@/lib/server/http";
import { readImage } from "@/lib/server/storage";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const query = new URL(request.url).searchParams;
    const kind = query.get("kind") ?? "result";
    if (kind !== "before" && kind !== "result") {
      throw new ApiError("INVALID_INPUT", 400, "kind");
    }
    const rawIndex = query.get("index") ?? "0";
    if (!/^\d+$/.test(rawIndex)) {
      throw new ApiError("INVALID_INPUT", 400, "index");
    }
    const index = Number(rawIndex);
    if (!Number.isSafeInteger(index)) {
      throw new ApiError("INVALID_INPUT", 400, "index");
    }

    const review = await getAdminDb().collection("reviews").doc(id).get();
    if (!review.exists) throw new ApiError("NOT_FOUND", 404);
    const data = review.data() as Record<string, unknown>;
    let path: string | undefined;
    if (kind === "before") {
      path =
        typeof data.beforePhotoPath === "string"
          ? data.beforePhotoPath
          : undefined;
    } else {
      const paths = Array.isArray(data.photoPaths)
        ? data.photoPaths.filter(
            (value): value is string => typeof value === "string",
          )
        : [];
      path = paths[index];
    }
    if (!path) throw new ApiError("NOT_FOUND", 404);

    const image = await readImage(path);
    if (!image) throw new ApiError("NOT_FOUND", 404);
    return new Response(image.bytes as unknown as BodyInit, {
      status: 200,
      headers: {
        "content-type": image.contentType,
        "cache-control": "public, max-age=31536000, immutable",
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}
