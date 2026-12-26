const FACEBOOK_SHARER_URL = "https://www.facebook.com/sharer/sharer.php";

export function buildPublicReviewUrl(
  baseUrl: string,
  providerId: string,
  serviceId: string,
): string {
  const url = new URL(
    `/providers/${encodeURIComponent(providerId)}`,
    baseUrl,
  );
  url.searchParams.set("service", serviceId);
  url.hash = "reviews";
  return url.toString();
}

export function buildFacebookShareUrl(publicUrl: string): string {
  const url = new URL(FACEBOOK_SHARER_URL);
  url.searchParams.set("u", publicUrl);
  return url.toString();
}
