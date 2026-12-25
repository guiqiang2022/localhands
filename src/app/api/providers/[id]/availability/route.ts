import { getProviderMonth } from "@/lib/server/availability-service";
import { ApiError, jsonError } from "@/lib/server/http";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const params = new URL(request.url).searchParams;
    const serviceId = params.get("serviceId")?.trim();
    if (!serviceId) {
      throw new ApiError("INVALID_INPUT", 400, "serviceId");
    }
    const month = params.get("month") ?? undefined;
    return Response.json(await getProviderMonth(id, serviceId, month));
  } catch (error) {
    return jsonError(error);
  }
}
