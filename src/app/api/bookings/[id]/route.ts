import { bookingActionSchema } from "@/lib/domain/validation";
import { requireUser } from "@/lib/server/auth";
import { transitionBooking } from "@/lib/server/bookings";
import { jsonError, parseJson } from "@/lib/server/http";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await requireUser(request);
    const input = bookingActionSchema.parse(await parseJson(request));
    const { id } = await context.params;
    await transitionBooking(actor.uid, id, input);
    return Response.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
