import {
  MAX_QUOTE_REQUEST_BODY_BYTES,
  quoteRequestInputSchema,
} from "@/lib/domain/quote-requests";
import { requireUser } from "@/lib/server/auth";
import { ApiError, jsonError, parseJson } from "@/lib/server/http";
import { compressImageForStorage } from "@/lib/server/image-processing";
import { readFormDataBounded } from "@/lib/server/multipart";
import {
  createQuoteRequest,
  listNearbyQuoteRequests,
  listOwnQuoteRequests,
  type PreparedQuotePhoto,
} from "@/lib/server/quote-requests";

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
    const scope = new URL(request.url).searchParams.get("scope") ?? "mine";
    if (scope === "mine") {
      return Response.json({ requests: await listOwnQuoteRequests(actor.uid) });
    }
    if (scope === "nearby") {
      return Response.json(await listNearbyQuoteRequests(actor.uid));
    }
    throw new ApiError("INVALID_INPUT", 400, "scope");
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requireUser(request);
    const contentType = request.headers.get("content-type") ?? "";
    let rawInput: unknown;
    let photo: PreparedQuotePhoto | undefined;
    if (contentType.toLowerCase().startsWith("multipart/form-data")) {
      const form = await readFormDataBounded(
        request,
        MAX_QUOTE_REQUEST_BODY_BYTES,
        "photo",
      );
      const rawRequest = form.get("request");
      if (typeof rawRequest !== "string") {
        throw new ApiError("INVALID_INPUT", 400, "request");
      }
      for (const key of form.keys()) {
        if (key !== "request" && key !== "photo") {
          throw new ApiError("INVALID_INPUT", 400, key);
        }
      }
      try {
        rawInput = JSON.parse(rawRequest);
      } catch {
        throw new ApiError("INVALID_INPUT", 400, "request");
      }
      const photos = form.getAll("photo");
      if (photos.length > 1) throw new ApiError("INVALID_INPUT", 400, "photo");
      if (photos.length === 1) {
        const file = photos[0];
        if (!looksLikeFile(file)) throw new ApiError("INVALID_INPUT", 400, "photo");
        const bytes = new Uint8Array(await file.arrayBuffer());
        photo = await compressImageForStorage(bytes, file.type, "photo");
      }
    } else {
      rawInput = await parseJson(request);
    }
    const input = quoteRequestInputSchema.parse(rawInput);
    const view = await createQuoteRequest(actor.uid, input, photo);
    return Response.json({ request: view }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
