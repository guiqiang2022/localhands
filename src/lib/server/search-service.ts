import { searchProviders, type SearchResult } from "@/lib/domain/search";
import { getAdminDb } from "./firebase-admin";
import { getDefaultGeocoder } from "./geocoder";
import { ApiError } from "./http";
import { toSearchCandidates, type ProviderRecord } from "./providers";

export interface SearchResponse {
  origin: {
    formattedAddress: string;
    lat: number;
    lng: number;
  };
  results: SearchResult[];
}

export async function searchNearby(
  address: string,
  radiusKm: number,
  query: string,
): Promise<SearchResponse> {
  const trimmedAddress = address.trim();
  if (!trimmedAddress) {
    throw new ApiError("INVALID_INPUT", 400, "address");
  }
  if (!Number.isInteger(radiusKm) || radiusKm < 1 || radiusKm > 100) {
    throw new ApiError("INVALID_INPUT", 400, "radiusKm");
  }

  const origin = await getDefaultGeocoder().geocode(trimmedAddress);
  if (!origin) {
    throw new ApiError("ADDRESS_NOT_FOUND", 400, "address");
  }

  const snapshot = await getAdminDb().collection("providers").get();
  const candidates = snapshot.docs.flatMap((doc) =>
    toSearchCandidates(doc.data() as ProviderRecord),
  );
  const results = searchProviders(
    candidates,
    { lat: origin.lat, lng: origin.lng },
    { radiusKm, query },
  );

  return {
    origin: {
      formattedAddress: origin.formattedAddress,
      lat: origin.lat,
      lng: origin.lng,
    },
    results,
  };
}
