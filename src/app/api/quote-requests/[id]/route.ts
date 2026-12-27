import { quotePatchSchema } from "@/lib/domain/quote-requests";
import { requireUser } from "@/lib/server/auth";
import { jsonError, parseJson } from "@/lib/server/http";
import {
  closeQuoteRequest,
  selectQuote,
} from "@/lib/server/quote-requests";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await requireUser(request);
    const { id } = await context.params;
    const input = quotePatchSchema.parse(await parseJson(request));
    const view =
      input.action === "close"
        ? await closeQuoteRequest(actor.uid, id)
        : await selectQuote(actor.uid, id, input.quoteId);
    return Response.json({ request: view });
  } catch (error) {
    return jsonError(error);
  }
}
