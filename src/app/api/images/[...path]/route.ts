import { jsonError } from "@/lib/server/http";
import { readImage } from "@/lib/server/storage";

const ALLOWED_IMAGE_PATH =
  /^(?:providers\/[A-Za-z0-9_-]+\/work\/[0-9a-f-]+\.(?:jpg|png|webp)|reviews\/[A-Za-z0-9_-]{1,128}\/[0-9a-f-]+\.(?:jpg|png|webp))$/;

export async function GET(
  _request: Request,
  context: { params: Promise<{ path: string[] }> },
) {
  try {
    const { path } = await context.params;
    const objectPath = path.join("/");
    if (!ALLOWED_IMAGE_PATH.test(objectPath)) {
      return Response.json({ error: { code: "NOT_FOUND" } }, { status: 404 });
    }
    const image = await readImage(objectPath);
    if (!image) {
      return Response.json({ error: { code: "NOT_FOUND" } }, { status: 404 });
    }
    return new Response(image.bytes as unknown as BodyInit, {
      status: 200,
      headers: {
        "content-type": image.contentType,
        "cache-control": "public, max-age=31536000, immutable",
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}
