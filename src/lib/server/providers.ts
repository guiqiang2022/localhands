import { haversineKm } from "@/lib/domain/geo";
import type { ImageMimeType } from "@/lib/domain/image";
import type { CategoryId } from "@/lib/domain/categories";
import type {
  PublicProvider,
  SearchCandidate,
} from "@/lib/domain/search";
import type {
  Availability,
  Locale,
} from "@/lib/domain/types";
import { getAdminDb } from "./firebase-admin";
import {
  getDefaultGeocoder,
  type GeocodePrecision,
} from "./geocoder";
import { ApiError } from "./http";
import { imageUrlForPath } from "./storage";

export const DEFAULT_CURRENCY = "CAD";

export interface ProviderLocation {
  input: string;
  formattedAddress: string;
  lat: number;
  lng: number;
}

export interface ProviderRecord {
  uid: string;
  displayName: string;
  contactEmail: string;
  locale: Locale;
  category: CategoryId;
  customCategory?: string;
  serviceTitle: string;
  description: string;
  priceCents: number;
  currency: string;
  workPhotoPath: string;
  workPhotoContentType: ImageMimeType;
  serviceLocation: ProviderLocation;
  locationPrecision: GeocodePrecision;
  serviceRadiusKm: number;
  availability: Availability;
  ratingSum: number;
  ratingCount: number;
  ratingAvg: number;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface OwnProviderProfile extends PublicProvider {
  contactEmail: string;
  locale: Locale;
  ratingSum: number;
  workPhotoPath: string;
  workPhotoContentType: ImageMimeType;
  serviceLocation: ProviderLocation;
  locationPrecision: GeocodePrecision;
  availability: Availability;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface ReviewView {
  rating: number;
  comment: string;
  photoUrls: string[];
  reviewerName: string;
  createdAt: string | null;
}

function isoDate(value: unknown): string | null {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string") return value;
  if (
    value &&
    typeof value === "object" &&
    "toDate" in value &&
    typeof value.toDate === "function"
  ) {
    return value.toDate().toISOString();
  }
  return null;
}

export function publicProvider(record: ProviderRecord): PublicProvider {
  return {
    uid: record.uid,
    displayName: record.displayName,
    category: record.category,
    ...(record.customCategory
      ? { customCategory: record.customCategory }
      : {}),
    serviceTitle: record.serviceTitle,
    description: record.description,
    priceCents: record.priceCents,
    currency: record.currency,
    workPhotoUrl: imageUrlForPath(record.workPhotoPath),
    serviceRadiusKm: record.serviceRadiusKm,
    ratingAvg: record.ratingAvg ?? 0,
    ratingCount: record.ratingCount ?? 0,
  };
}

export function toSearchCandidate(record: ProviderRecord): SearchCandidate {
  return {
    ...publicProvider(record),
    location: {
      lat: record.serviceLocation.lat,
      lng: record.serviceLocation.lng,
    },
  };
}

function ownProviderProfile(record: ProviderRecord): OwnProviderProfile {
  return {
    ...publicProvider(record),
    contactEmail: record.contactEmail,
    locale: record.locale,
    ratingSum: record.ratingSum ?? 0,
    workPhotoPath: record.workPhotoPath,
    workPhotoContentType: record.workPhotoContentType,
    serviceLocation: record.serviceLocation,
    locationPrecision: record.locationPrecision,
    availability: record.availability,
    createdAt: isoDate(record.createdAt),
    updatedAt: isoDate(record.updatedAt),
  };
}

export async function getProviderRecord(
  uid: string,
): Promise<ProviderRecord | null> {
  const snapshot = await getAdminDb()
    .collection("providers")
    .doc(uid)
    .get();
  if (!snapshot.exists) return null;
  return snapshot.data() as ProviderRecord;
}

export async function getOwnProvider(
  uid: string,
): Promise<OwnProviderProfile | null> {
  const record = await getProviderRecord(uid);
  return record ? ownProviderProfile(record) : null;
}

function toReviewView(data: Record<string, unknown>): ReviewView {
  const photoPaths = Array.isArray(data.photoPaths)
    ? data.photoPaths.filter((value): value is string => typeof value === "string")
    : [];
  return {
    rating: Number(data.rating),
    comment: typeof data.comment === "string" ? data.comment : "",
    photoUrls: photoPaths.map(imageUrlForPath),
    reviewerName:
      typeof data.reviewerName === "string" ? data.reviewerName : "Neighbour",
    createdAt: isoDate(data.createdAt),
  };
}

export async function getProviderDetail(
  uid: string,
  originAddress?: string,
): Promise<{
  provider: PublicProvider & { distanceKm?: number };
  reviews: ReviewView[];
}> {
  const record = await getProviderRecord(uid);
  if (!record) throw new ApiError("PROVIDER_NOT_FOUND", 404);

  const provider: PublicProvider & { distanceKm?: number } =
    publicProvider(record);
  if (originAddress) {
    const geocoder = getDefaultGeocoder();
    const origin = await geocoder.geocode(originAddress);
    if (!origin) throw new ApiError("ADDRESS_NOT_FOUND", 400, "origin");
    provider.distanceKm = haversineKm(
      { lat: origin.lat, lng: origin.lng },
      {
        lat: record.serviceLocation.lat,
        lng: record.serviceLocation.lng,
      },
    );
  }

  const reviewsSnapshot = await getAdminDb()
    .collection("reviews")
    .where("providerId", "==", uid)
    .get();
  const reviews = reviewsSnapshot.docs
    .map((doc) => toReviewView(doc.data()))
    .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));

  return { provider, reviews };
}
