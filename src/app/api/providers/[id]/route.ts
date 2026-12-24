import { getProviderDetail } from "@/lib/server/providers";
import { jsonError } from "@/lib/server/http";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const origin =
      new URL(request.url).searchParams.get("origin")?.trim() || undefined;
    return Response.json(await getProviderDetail(id, origin));
  } catch (error) {
    return jsonError(error);
  }
}
