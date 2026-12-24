import { categoryLabel, type CategoryId } from "./categories";
import { haversineKm } from "./geo";
import type { GeoPoint } from "./types";

export interface SearchCandidate {
  uid: string;
  displayName: string;
  category: CategoryId;
  customCategory?: string | null;
  serviceTitle: string;
  description: string;
  priceCents: number;
  currency: string;
  workPhotoUrl: string;
  serviceRadiusKm: number;
  ratingAvg: number;
  ratingCount: number;
  location: GeoPoint;
}

export type PublicProvider = Omit<SearchCandidate, "location">;

export interface SearchResult extends PublicProvider {
  distanceKm: number;
}

export interface SearchOptions {
  radiusKm: number;
  query: string;
}

export function searchProviders(
  providers: readonly SearchCandidate[],
  origin: GeoPoint,
  options: SearchOptions,
): SearchResult[] {
  const query = options.query.trim().toLocaleLowerCase();
  const matches: SearchResult[] = [];

  for (const provider of providers) {
    const distanceKm = haversineKm(origin, provider.location);
    if (distanceKm > options.radiusKm) continue;
    if (distanceKm > provider.serviceRadiusKm) continue;

    if (query) {
      const haystack = [
        provider.category,
        categoryLabel("en", provider.category),
        categoryLabel("zh", provider.category),
        provider.customCategory ?? "",
        provider.serviceTitle,
        provider.description,
      ]
        .join("\n")
        .toLocaleLowerCase();
      if (!haystack.includes(query)) continue;
    }

    matches.push({
      uid: provider.uid,
      displayName: provider.displayName,
      category: provider.category,
      customCategory: provider.customCategory,
      serviceTitle: provider.serviceTitle,
      description: provider.description,
      priceCents: provider.priceCents,
      currency: provider.currency,
      workPhotoUrl: provider.workPhotoUrl,
      serviceRadiusKm: provider.serviceRadiusKm,
      ratingAvg: provider.ratingAvg,
      ratingCount: provider.ratingCount,
      distanceKm,
    });
  }

  return matches.sort(
    (a, b) =>
      a.distanceKm - b.distanceKm ||
      b.ratingAvg - a.ratingAvg ||
      a.uid.localeCompare(b.uid),
  );
}
