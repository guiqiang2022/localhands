import { validateBookingInput } from "@/lib/domain/validation";
import { createBooking, listBookings } from "@/lib/server/bookings";
import { requireUser } from "@/lib/server/auth";
import {
  ApiError,
  jsonError,
  parseJson,
} from "@/lib/server/http";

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
    const input = validateBookingInput(await parseJson(request));
    return Response.json(await createBooking(actor.uid, input), {
      status: 201,
    });
  } catch (error) {
    return jsonError(error);
  }
}
