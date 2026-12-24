import { getProviderMonth } from "@/lib/server/availability-service";
import { jsonError } from "@/lib/server/http";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const month =
      new URL(request.url).searchParams.get("month") ?? undefined;
    return Response.json(await getProviderMonth(id, month));
  } catch (error) {
    return jsonError(error);
  }
}
