import { requireUser } from "@/lib/server/auth";
import { jsonError } from "@/lib/server/http";
import { readQuoteRequestPhoto } from "@/lib/server/quote-requests";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await requireUser(request);
    const { id } = await context.params;
    const image = await readQuoteRequestPhoto(actor.uid, id);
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
