import { categoryLabel, type CategoryId } from "./categories";
import { haversineKm } from "./geo";
import type { GeoPoint } from "./types";

export interface PublicService {
  providerId: string;
  serviceId: string;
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
}

export interface SearchCandidate extends PublicService {
  location: GeoPoint;
}

export interface SearchResult extends PublicService {
  distanceKm: number;
}

export interface SearchOptions {
  radiusKm: number;
  query: string;
}

export function searchProviders(
  candidates: readonly SearchCandidate[],
  origin: GeoPoint,
  options: SearchOptions,
): SearchResult[] {
  const query = options.query.trim().toLocaleLowerCase();
  const matches: SearchResult[] = [];

  for (const candidate of candidates) {
    const distanceKm = haversineKm(origin, candidate.location);
    if (distanceKm > options.radiusKm) continue;
    if (distanceKm > candidate.serviceRadiusKm) continue;

    if (query) {
      const haystack = [
        candidate.category,
        categoryLabel("en", candidate.category),
        categoryLabel("zh", candidate.category),
        candidate.customCategory ?? "",
        candidate.serviceTitle,
        candidate.description,
      ]
        .join("\n")
        .toLocaleLowerCase();
      if (!haystack.includes(query)) continue;
    }

    matches.push({
      providerId: candidate.providerId,
      serviceId: candidate.serviceId,
      displayName: candidate.displayName,
      category: candidate.category,
      customCategory: candidate.customCategory,
      serviceTitle: candidate.serviceTitle,
      description: candidate.description,
      priceCents: candidate.priceCents,
      currency: candidate.currency,
      workPhotoUrl: candidate.workPhotoUrl,
      serviceRadiusKm: candidate.serviceRadiusKm,
      ratingAvg: candidate.ratingAvg,
      ratingCount: candidate.ratingCount,
      distanceKm,
    });
  }

  return matches.sort(
    (a, b) =>
      a.distanceKm - b.distanceKm ||
      b.ratingAvg - a.ratingAvg ||
      a.providerId.localeCompare(b.providerId) ||
      a.serviceId.localeCompare(b.serviceId),
  );
}
