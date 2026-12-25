import {
  MAX_BOOKING_BODY_BYTES,
  validateBookingInput,
  type BookingCreateInput,
} from "@/lib/domain/validation";
import {
  createBooking,
  listBookings,
  type PreparedBookingPhoto,
} from "@/lib/server/bookings";
import { requireUser } from "@/lib/server/auth";
import {
  ApiError,
  jsonError,
  parseJson,
} from "@/lib/server/http";
import { readFormDataBounded } from "@/lib/server/multipart";
import { validateImageBytes } from "@/lib/server/storage";

function looksLikeFile(value: FormDataEntryValue): value is File {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as File).arrayBuffer === "function"
  );
}

export async function GET(request: Request) {
  try {
    const actor = await requireUser(request);
    const role = new URL(request.url).searchParams.get("role") ?? "booker";
    if (role !== "booker" && role !== "provider") {
      throw new ApiError("INVALID_INPUT", 400, "role");
    }
    return Response.json({
      role,
      bookings: await listBookings(actor.uid, role),
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requireUser(request);
    const contentType = request.headers.get("content-type") ?? "";
    let input: BookingCreateInput;
    let photo: PreparedBookingPhoto | undefined;
    if (contentType.toLowerCase().startsWith("multipart/form-data")) {
      const form = await readFormDataBounded(
        request,
        MAX_BOOKING_BODY_BYTES,
        "photo",
      );
      const raw: Record<string, unknown> = {};
      for (const [key, value] of form.entries()) {
        if (key === "photo") continue;
        if (typeof value !== "string") {
          throw new ApiError("INVALID_INPUT", 400, key);
        }
        raw[key] = value;
      }
      input = validateBookingInput(raw);
      const photos = form.getAll("photo");
      if (photos.length > 1) {
        throw new ApiError("INVALID_INPUT", 400, "photo");
      }
      if (photos.length === 1) {
        const file = photos[0];
        if (!looksLikeFile(file)) {
          throw new ApiError("INVALID_INPUT", 400, "photo");
        }
        const bytes = new Uint8Array(await file.arrayBuffer());
        const imageType = validateImageBytes(bytes, file.type, "photo");
        photo = { bytes, contentType: imageType };
      }
    } else {
      input = validateBookingInput(await parseJson(request));
    }
    return Response.json(await createBooking(actor.uid, input, photo), {
      status: 201,
    });
  } catch (error) {
    return jsonError(error);
  }
}
