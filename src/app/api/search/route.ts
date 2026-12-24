import { jsonError } from "@/lib/server/http";
import { searchNearby } from "@/lib/server/search-service";

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const address = params.get("address") ?? "";
    const radiusRaw = params.get("radiusKm");
    const radiusKm = radiusRaw === null ? Number.NaN : Number(radiusRaw);
    const query = params.get("q") ?? "";
    return Response.json(await searchNearby(address, radiusKm, query));
  } catch (error) {
    return jsonError(error);
  }
}
