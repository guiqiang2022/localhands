import { ApiError } from "./http";

/**
 * Buffer a request body only up to a fixed byte budget before multipart
 * parsing. Reading formData() directly would materialize an arbitrarily large
 * upload in memory before the per-file checks can run.
 */
export async function readFormDataBounded(
  request: Request,
  maxBytes: number,
  field: string,
): Promise<FormData> {
  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader !== null) {
    const contentLength = Number(contentLengthHeader);
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      throw new ApiError("PAYLOAD_TOO_LARGE", 413, field);
    }
  }

  if (!request.body) throw new ApiError("INVALID_INPUT", 400, field);
  const contentType = request.headers.get("content-type");
  if (!contentType) throw new ApiError("INVALID_INPUT", 400, field);

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new ApiError("PAYLOAD_TOO_LARGE", 413, field);
      }
      chunks.push(value);
    }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError("INVALID_INPUT", 400, field);
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    return await new Response(bytes, {
      headers: { "content-type": contentType },
    }).formData();
  } catch {
    throw new ApiError("INVALID_INPUT", 400, field);
  }
}
