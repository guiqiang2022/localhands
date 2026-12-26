import { haversineKm } from "@/lib/domain/geo";
import type { ImageMimeType } from "@/lib/domain/image";
import type { CategoryId } from "@/lib/domain/categories";
import type {
  PublicService,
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

export interface ServiceRecord {
  id: string;
  category: CategoryId;
  customCategory?: string;
  serviceTitle: string;
  description: string;
  priceCents: number;
  currency: string;
  workPhotoPath: string;
  workPhotoContentType: ImageMimeType;
  serviceRadiusKm: number;
  availability: Availability;
  ratingSum: number;
  ratingCount: number;
  ratingAvg: number;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface ProviderRecord {
  uid: string;
  displayName: string;
  contactEmail: string;
  contactPhone?: string;
  locale: Locale;
  serviceLocation: ProviderLocation;
  locationPrecision: GeocodePrecision;
  services: ServiceRecord[];
  revision: number;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface OwnProviderService
  extends Omit<ServiceRecord, "createdAt" | "updatedAt"> {
  workPhotoUrl: string;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface OwnProviderProfile {
  uid: string;
  displayName: string;
  contactEmail: string;
  contactPhone?: string;
  locale: Locale;
  revision: number;
  serviceLocation: ProviderLocation;
  locationPrecision: GeocodePrecision;
  services: OwnProviderService[];
  createdAt: string | null;
  updatedAt: string | null;
}

export interface ReviewView {
  serviceId: string;
  rating: number;
  comment: string;
  beforePhotoUrl?: string;
  photoUrls: string[];
  reviewerName: string;
  createdAt: string | null;
}

export interface ProviderDetail {
  provider: {
    uid: string;
    displayName: string;
    services: PublicService[];
    distanceKm?: number;
  };
  reviews: ReviewView[];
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

export function publicService(
  record: ProviderRecord,
  service: ServiceRecord,
): PublicService {
  return {
    providerId: record.uid,
    serviceId: service.id,
    displayName: record.displayName,
    category: service.category,
    ...(service.customCategory
      ? { customCategory: service.customCategory }
      : {}),
    serviceTitle: service.serviceTitle,
    description: service.description,
    priceCents: service.priceCents,
    currency: service.currency,
    workPhotoUrl: imageUrlForPath(service.workPhotoPath),
    serviceRadiusKm: service.serviceRadiusKm,
    ratingAvg: service.ratingAvg ?? 0,
    ratingCount: service.ratingCount ?? 0,
  };
}

export function toSearchCandidates(record: ProviderRecord): SearchCandidate[] {
  return record.services.map((service) => ({
    ...publicService(record, service),
    location: {
      lat: record.serviceLocation.lat,
      lng: record.serviceLocation.lng,
    },
  }));
}

function ownProviderProfile(record: ProviderRecord): OwnProviderProfile {
  return {
    uid: record.uid,
    displayName: record.displayName,
    contactEmail: record.contactEmail,
    ...(record.contactPhone ? { contactPhone: record.contactPhone } : {}),
    locale: record.locale,
    revision: record.revision,
    serviceLocation: record.serviceLocation,
    locationPrecision: record.locationPrecision,
    services: record.services.map((service) => ({
      id: service.id,
      category: service.category,
      ...(service.customCategory
        ? { customCategory: service.customCategory }
        : {}),
      serviceTitle: service.serviceTitle,
      description: service.description,
      priceCents: service.priceCents,
      currency: service.currency,
      workPhotoUrl: imageUrlForPath(service.workPhotoPath),
      workPhotoPath: service.workPhotoPath,
      workPhotoContentType: service.workPhotoContentType,
      serviceRadiusKm: service.serviceRadiusKm,
      availability: service.availability,
      ratingSum: service.ratingSum ?? 0,
      ratingCount: service.ratingCount ?? 0,
      ratingAvg: service.ratingAvg ?? 0,
      createdAt: isoDate(service.createdAt),
      updatedAt: isoDate(service.updatedAt),
    })),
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

function toReviewView(id: string, data: Record<string, unknown>): ReviewView {
  const photoPaths = Array.isArray(data.photoPaths)
    ? data.photoPaths.filter((value): value is string => typeof value === "string")
    : [];
  const encodedId = encodeURIComponent(id);
  return {
    serviceId: typeof data.serviceId === "string" ? data.serviceId : "",
    rating: Number(data.rating),
    comment: typeof data.comment === "string" ? data.comment : "",
    ...(typeof data.beforePhotoPath === "string" &&
    data.beforePhotoPath.length > 0
      ? {
          beforePhotoUrl: `/api/reviews/${encodedId}/photo?kind=before`,
        }
      : {}),
    photoUrls: photoPaths.map(
      (_, index) =>
        `/api/reviews/${encodedId}/photo?kind=result&index=${index}`,
    ),
    reviewerName:
      typeof data.reviewerName === "string" ? data.reviewerName : "Neighbour",
    createdAt: isoDate(data.createdAt),
  };
}

export async function getProviderDetail(
  uid: string,
  originAddress?: string,
): Promise<ProviderDetail> {
  const record = await getProviderRecord(uid);
  if (!record) throw new ApiError("PROVIDER_NOT_FOUND", 404);

  const provider: ProviderDetail["provider"] = {
    uid: record.uid,
    displayName: record.displayName,
    services: record.services.map((service) => publicService(record, service)),
  };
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
    .map((doc) => toReviewView(doc.id, doc.data()))
    .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));

  return { provider, reviews };
}
