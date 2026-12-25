import { describe, expect, it } from "vitest";
import { readFormDataBounded } from "@/lib/server/multipart";

describe("readFormDataBounded", () => {
  it("parses a multipart form within the configured limit", async () => {
    const form = new FormData();
    form.set("rating", "5");
    form.append(
      "photos",
      new File([new Uint8Array([1, 2, 3])], "review.png", {
        type: "image/png",
      }),
    );
    const parsed = await readFormDataBounded(
      new Request("http://localhost/form", { method: "POST", body: form }),
      1024,
      "photos",
    );
    expect(parsed.get("rating")).toBe("5");
    expect((parsed.get("photos") as File).name).toBe("review.png");
  });

  it("stops reading a streamed body that exceeds the limit", async () => {
    const request = new Request("http://localhost/form", {
      method: "POST",
      headers: { "content-type": "multipart/form-data; boundary=x" },
      body: new Uint8Array(1025).fill(65),
    });
    await expect(
      readFormDataBounded(request, 1024, "photos"),
    ).rejects.toMatchObject({
      code: "PAYLOAD_TOO_LARGE",
      status: 413,
      field: "photos",
    });
  });

  it("rejects an oversized declared Content-Length before reading the body", async () => {
    let bodyAccessed = false;
    const request = {
      headers: new Headers({
        "content-type": "multipart/form-data; boundary=x",
        "content-length": "100000000",
      }),
      get body() {
        bodyAccessed = true;
        throw new Error("The body stream must not be touched.");
      },
    } as unknown as Request;
    await expect(
      readFormDataBounded(request, 1024, "photo"),
    ).rejects.toMatchObject({
      code: "PAYLOAD_TOO_LARGE",
      status: 413,
      field: "photo",
    });
    expect(bodyAccessed).toBe(false);
  });

  it("accepts five maximum-size photos inside the 28 MiB profile budget", async () => {
    const maxPhotoBytes = 5 * 1024 * 1024;
    const form = new FormData();
    form.set(
      "profile",
      JSON.stringify({
        services: Array.from({ length: 5 }, (_, index) => ({
          clientKey: `draft-${index}`,
        })),
      }),
    );
    for (let index = 0; index < 5; index += 1) {
      form.append(
        `photo:draft-${index}`,
        new File(
          [new Uint8Array(maxPhotoBytes)],
          `photo-${index}.png`,
          { type: "image/png" },
        ),
      );
    }
    const request = new Request("http://localhost/form", {
      method: "POST",
      body: form,
    });
    const parsed = await readFormDataBounded(
      request,
      28 * 1024 * 1024,
      "photo",
    );
    for (let index = 0; index < 5; index += 1) {
      const file = parsed.get(`photo:draft-${index}`) as File;
      expect(file.size).toBe(maxPhotoBytes);
    }
  });

  it("rejects six maximum-size photos as over the 28 MiB profile budget", async () => {
    const maxPhotoBytes = 5 * 1024 * 1024;
    const form = new FormData();
    for (let index = 0; index < 6; index += 1) {
      form.append(
        `photo:draft-${index}`,
        new File(
          [new Uint8Array(maxPhotoBytes)],
          `photo-${index}.png`,
          { type: "image/png" },
        ),
      );
    }
    const request = new Request("http://localhost/form", {
      method: "POST",
      body: form,
    });
    await expect(
      readFormDataBounded(request, 28 * 1024 * 1024, "photo"),
    ).rejects.toMatchObject({
      code: "PAYLOAD_TOO_LARGE",
      status: 413,
      field: "photo",
    });
  });
});
