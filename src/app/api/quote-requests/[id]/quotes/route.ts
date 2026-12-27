import { quoteInquirySchema } from "@/lib/domain/quote-requests";
import { requireUser } from "@/lib/server/auth";
import { jsonError, parseJson } from "@/lib/server/http";
import { submitQuote } from "@/lib/server/quote-requests";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await requireUser(request);
    const { id } = await context.params;
    const input = quoteInquirySchema.parse(await parseJson(request));
    const quote = await submitQuote(actor.uid, id, input);
    return Response.json({ quote }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
