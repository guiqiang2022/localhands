export function buildProviderPublicUrl(
  baseUrl: string,
  providerId: string,
): string {
  return new URL(
    `/providers/${encodeURIComponent(providerId)}`,
    baseUrl,
  ).toString();
}

export function buildWhatsAppShareUrl(
  publicUrl: string,
  message: string,
): string {
  const url = new URL("https://wa.me/");
  url.searchParams.set("text", `${message} ${publicUrl}`);
  return url.toString();
}

export function buildXShareUrl(
  publicUrl: string,
  message: string,
): string {
  const url = new URL("https://x.com/intent/post");
  url.searchParams.set("text", message);
  url.searchParams.set("url", publicUrl);
  return url.toString();
}
