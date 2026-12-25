import { requireUser } from "@/lib/server/auth";
import { getAdminDb } from "@/lib/server/firebase-admin";
import { ApiError, jsonError } from "@/lib/server/http";
import { readImage } from "@/lib/server/storage";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await requireUser(request);
    const { id } = await context.params;
    const snapshot = await getAdminDb().collection("bookings").doc(id).get();
    if (!snapshot.exists) throw new ApiError("NOT_FOUND", 404);
    const booking = snapshot.data() as {
      bookerId?: string;
      providerId?: string;
      photoPath?: string;
    };
    if (actor.uid !== booking.bookerId && actor.uid !== booking.providerId) {
      throw new ApiError("NOT_FOUND", 404);
    }
    if (!booking.photoPath) throw new ApiError("NOT_FOUND", 404);
    const image = await readImage(booking.photoPath);
    if (!image) throw new ApiError("NOT_FOUND", 404);
    return new Response(image.bytes as unknown as BodyInit, {
      status: 200,
      headers: {
        "content-type": image.contentType,
        "cache-control": "private, no-store",
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}
