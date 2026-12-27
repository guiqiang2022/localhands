import { haversineKm } from "@/lib/domain/geo";
import type { ImageMimeType } from "@/lib/domain/image";
import type { Availability } from "@/lib/domain/types";
import {
  formatServiceArea,
  isQuoteReachable,
  maximumServiceRadiusKm,
  type QuoteInquiryInput,
  type QuoteRequestInput,
} from "@/lib/domain/quote-requests";
import { getAdminDb } from "./firebase-admin";
import { getDefaultGeocoder } from "./geocoder";
import { ApiError } from "./http";
import type { BookingContact } from "./bookings";
import { getProviderRecord, type ProviderRecord } from "./providers";
import {
  deleteImage,
  quoteRequestPhotoPath,
  readImage,
  saveImage,
} from "./storage";

export type QuoteStatus = "open" | "awarded" | "closed";
export type QuoteState = "submitted" | "selected" | "not_selected";

export interface QuoteLocation {
  lat: number;
  lng: number;
  formattedAddress: string;
}

export type QuoteContact = Omit<BookingContact, "phone" | "doorNumber"> & {
  phone?: string;
  doorNumber?: string;
};

export interface QuoteRequestRecord {
  bookerId: string;
  title: string;
  description: string;
  budgetCents: number;
  currency: "CAD";
  contact: QuoteContact;
  serviceLocation: QuoteLocation;
  photoPath?: string;
  photoContentType?: ImageMimeType;
  availability: Availability;
  status: QuoteStatus;
  selectedQuoteId?: string;
  selectedAt?: unknown;
  closedAt?: unknown;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface QuoteRecord {
  providerId: string;
  providerName: string;
  amountCents: number;
  currency: "CAD";
  message: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface QuoteView {
  id: string;
  providerId: string;
  providerName: string;
  amountCents: number;
  currency: "CAD";
  message: string;
  status: QuoteState;
  createdAt: string | null;
  updatedAt: string | null;
  providerContact: { email: string; phone: string | null } | null;
}

export interface QuoteRequestView {
  id: string;
  bookerId: string;
  title: string;
  description: string;
  budgetCents: number;
  currency: "CAD";
  hasPhoto: boolean;
  serviceArea: string;
  status: QuoteStatus;
  createdAt: string | null;
  updatedAt: string | null;
  selectedQuoteId: string | null;
  isOwner: boolean;
  distanceKm?: number;
  contact: QuoteContact | null;
  quotes?: QuoteView[];
  myQuote?: QuoteView | null;
  availability: Availability | null;
}

export interface PreparedQuotePhoto {
  bytes: Uint8Array;
  contentType: ImageMimeType;
}

export interface NearbyQuoteRequests {
  maxServiceRadiusKm: number;
  requests: QuoteRequestView[];
}

function isoDate(value: unknown): string | null {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string") return value;
  if (
    value &&
    typeof value === "object" &&
    "toDate" in value &&
    typeof (value as { toDate: () => Date }).toDate === "function"
  ) {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  return null;
}

function quoteView(id: string, data: QuoteRecord, quoteState: QuoteState): QuoteView {
  return {
    id,
    providerId: data.providerId,
    providerName: data.providerName,
    amountCents: data.amountCents,
    currency: data.currency,
    message: data.message,
    status: quoteState,
    createdAt: isoDate(data.createdAt),
    updatedAt: isoDate(data.updatedAt),
    providerContact: null,
  };
}

function quoteStateFor(record: QuoteRequestRecord, quoteId: string): QuoteState {
  if (record.status === "open") return "submitted";
  return record.selectedQuoteId === quoteId ? "selected" : "not_selected";
}

function baseView(id: string, data: QuoteRequestRecord): QuoteRequestView {
  return {
    id,
    bookerId: data.bookerId,
    title: data.title,
    description: data.description,
    budgetCents: data.budgetCents,
    currency: data.currency,
    hasPhoto: Boolean(data.photoPath),
    serviceArea: formatServiceArea(data.serviceLocation.formattedAddress),
    status: data.status,
    createdAt: isoDate(data.createdAt),
    updatedAt: isoDate(data.updatedAt),
    selectedQuoteId: data.selectedQuoteId ?? null,
    isOwner: false,
    contact: null,
    quotes: undefined,
    myQuote: null,
    availability: data.availability ?? null,
  };
}

async function ownView(id: string, data: QuoteRequestRecord): Promise<QuoteRequestView> {
  const db = getAdminDb();
  const quotesSnapshot = await db
    .collection("quoteRequests")
    .doc(id)
    .collection("quotes")
    .get();
  const selectedProvider =
    data.status === "awarded" && data.selectedQuoteId
      ? await getProviderRecord(data.selectedQuoteId)
      : null;
  const quotes = quotesSnapshot.docs
    .map((doc) => {
      const view = quoteView(doc.id, doc.data() as QuoteRecord, quoteStateFor(data, doc.id));
      if (doc.id === data.selectedQuoteId && selectedProvider) {
        view.providerContact = {
          email: selectedProvider.contactEmail,
          phone: selectedProvider.contactPhone ?? null,
        };
      }
      return view;
    })
    .sort((a, b) => (a.createdAt ?? "").localeCompare(b.createdAt ?? ""));
  return {
    ...baseView(id, data),
    isOwner: true,
    contact: data.contact,
    quotes,
  };
}

function distanceKmToRecord(provider: ProviderRecord, data: QuoteRequestRecord): number {
  return haversineKm(
    { lat: provider.serviceLocation.lat, lng: provider.serviceLocation.lng },
    { lat: data.serviceLocation.lat, lng: data.serviceLocation.lng },
  );
}

function providerCanReach(provider: ProviderRecord, data: QuoteRequestRecord): boolean {
  const maxRadius = maximumServiceRadiusKm(provider.services);
  return maxRadius > 0 && isQuoteReachable(distanceKmToRecord(provider, data), maxRadius);
}

export async function createQuoteRequest(
  bookerId: string,
  input: QuoteRequestInput,
  photo?: PreparedQuotePhoto,
): Promise<QuoteRequestView> {
  const location = await getDefaultGeocoder().geocode(input.address);
  if (!location) throw new ApiError("ADDRESS_NOT_FOUND", 400, "address");
  const db = getAdminDb();
  const ref = db.collection("quoteRequests").doc();
  const photoPath = photo
    ? quoteRequestPhotoPath(ref.id, photo.contentType)
    : undefined;
  if (photo && photoPath) await saveImage(photoPath, photo.bytes, photo.contentType);
  const { note, phone, doorNumber, ...contactBase } = input;
  const contact: QuoteContact = {
    bookerName: contactBase.bookerName,
    email: contactBase.email,
    address: contactBase.address,
    ...(phone ? { phone } : {}),
    ...(doorNumber ? { doorNumber } : {}),
    ...(note ? { note } : {}),
  };
  const now = new Date();
  const record: QuoteRequestRecord = {
    bookerId,
    title: input.title,
    description: input.description,
    budgetCents: input.budgetCents,
    currency: "CAD",
    contact,
    serviceLocation: {
      lat: location.lat,
      lng: location.lng,
      formattedAddress: location.formattedAddress,
    },
    ...(photo && photoPath
      ? { photoPath, photoContentType: photo.contentType }
      : {}),
    status: "open",
    availability: input.availability,
    createdAt: now,
    updatedAt: now,
  };
  try {
    await ref.set(record);
  } catch (error) {
    if (photoPath) await deleteImage(photoPath);
    throw error;
  }
  return ownView(ref.id, record);
}

export async function listOwnQuoteRequests(uid: string): Promise<QuoteRequestView[]> {
  const snapshot = await getAdminDb()
    .collection("quoteRequests")
    .where("bookerId", "==", uid)
    .get();
  const records = snapshot.docs.map((doc) => ({
    id: doc.id,
    data: doc.data() as QuoteRequestRecord,
  }));
  const views = await Promise.all(
    records.map(({ id, data }) => ownView(id, data)),
  );
  return views.sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
}

async function nearbyView(
  id: string,
  data: QuoteRequestRecord,
  provider: ProviderRecord,
  distanceKm: number,
): Promise<QuoteRequestView> {
  const db = getAdminDb();
  const quoteSnapshot = await db
    .collection("quoteRequests")
    .doc(id)
    .collection("quotes")
    .doc(provider.uid)
    .get();
  const assigned = data.status === "awarded" && data.selectedQuoteId === provider.uid;
  return {
    ...baseView(id, data),
    distanceKm,
    myQuote: quoteSnapshot.exists
      ? quoteView(quoteSnapshot.id, quoteSnapshot.data() as QuoteRecord, quoteStateFor(data, quoteSnapshot.id))
      : null,
    ...(assigned ? { contact: data.contact } : {}),
  };
}

export async function listNearbyQuoteRequests(uid: string): Promise<NearbyQuoteRequests> {
  const provider = await getProviderRecord(uid);
  if (!provider) return { maxServiceRadiusKm: 0, requests: [] };
  const maxServiceRadiusKm = maximumServiceRadiusKm(provider.services);
  const snapshot = await getAdminDb().collection("quoteRequests").get();
  const candidates: Array<{ id: string; data: QuoteRequestRecord; distanceKm: number }> = [];
  for (const doc of snapshot.docs) {
    const data = doc.data() as QuoteRequestRecord;
    if (data.status === "closed") continue;
    if (data.status === "awarded" && data.selectedQuoteId !== uid) continue;
    if (data.status === "awarded" && data.selectedQuoteId === uid) {
      candidates.push({ id: doc.id, data, distanceKm: distanceKmToRecord(provider, data) });
      continue;
    }
    if (data.status !== "open") continue;
    const distanceKm = distanceKmToRecord(provider, data);
    if (maxServiceRadiusKm <= 0 || !isQuoteReachable(distanceKm, maxServiceRadiusKm)) continue;
    candidates.push({ id: doc.id, data, distanceKm });
  }
  const views = await Promise.all(
    candidates.map(({ id, data, distanceKm }) => nearbyView(id, data, provider, distanceKm)),
  );
  return {
    maxServiceRadiusKm,
    requests: views.sort((a, b) => (a.distanceKm ?? 0) - (b.distanceKm ?? 0)),
  };
}

export async function submitQuote(
  providerId: string,
  requestId: string,
  input: QuoteInquiryInput,
): Promise<QuoteView> {
  const db = getAdminDb();
  const requestRef = db.collection("quoteRequests").doc(requestId);
  const providerRef = db.collection("providers").doc(providerId);
  const quoteRef = requestRef.collection("quotes").doc(providerId);
  const now = new Date();
  await db.runTransaction(async (transaction) => {
    const requestSnapshot = await transaction.get(requestRef);
    const providerSnapshot = await transaction.get(providerRef);
    const quoteSnapshot = await transaction.get(quoteRef);
    if (!requestSnapshot.exists) throw new ApiError("NOT_FOUND", 404);
    if (!providerSnapshot.exists) throw new ApiError("NOT_A_PROVIDER", 403);
    const request = requestSnapshot.data() as QuoteRequestRecord;
    const provider = providerSnapshot.data() as ProviderRecord;
    if (request.bookerId === providerId) throw new ApiError("SELF_QUOTE", 400);
    if (request.status !== "open") throw new ApiError("QUOTE_CLOSED", 409);
    if (!providerCanReach(provider, request)) throw new ApiError("OUTSIDE_QUOTE_AREA", 403);
    const quote: QuoteRecord = {
      providerId,
      providerName: provider.displayName,
      amountCents: input.amountCents,
      currency: "CAD",
      message: input.message ?? "",
      createdAt: quoteSnapshot.exists
        ? (quoteSnapshot.data() as QuoteRecord).createdAt
        : now,
      updatedAt: now,
    };
    transaction.set(quoteRef, quote);
  });
  const record = (await requestRef.get()).data() as QuoteRequestRecord;
  return quoteView(
    providerId,
    (await quoteRef.get()).data() as QuoteRecord,
    quoteStateFor(record, providerId),
  );
}

export async function selectQuote(
  uid: string,
  requestId: string,
  quoteId: string,
): Promise<QuoteRequestView> {
  const db = getAdminDb();
  const requestRef = db.collection("quoteRequests").doc(requestId);
  const quoteRef = requestRef.collection("quotes").doc(quoteId);
  await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(requestRef);
    if (!snapshot.exists) throw new ApiError("NOT_FOUND", 404);
    const record = snapshot.data() as QuoteRequestRecord;
    if (record.bookerId !== uid) throw new ApiError("NOT_FOUND", 404);
    if (record.status !== "open") throw new ApiError("QUOTE_CLOSED", 409);
    const quoteSnapshot = await transaction.get(quoteRef);
    if (!quoteSnapshot.exists) throw new ApiError("QUOTE_NOT_FOUND", 404);
    transaction.update(requestRef, {
      status: "awarded",
      selectedQuoteId: quoteId,
      selectedAt: new Date(),
      updatedAt: new Date(),
    });
  });
  const view = await getOwnQuoteRequest(uid, requestId);
  if (!view) throw new ApiError("NOT_FOUND", 404);
  return view;
}

export async function closeQuoteRequest(
  uid: string,
  requestId: string,
): Promise<QuoteRequestView> {
  const db = getAdminDb();
  const requestRef = db.collection("quoteRequests").doc(requestId);
  await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(requestRef);
    if (!snapshot.exists) throw new ApiError("NOT_FOUND", 404);
    const record = snapshot.data() as QuoteRequestRecord;
    if (record.bookerId !== uid) throw new ApiError("NOT_FOUND", 404);
    if (record.status !== "open") throw new ApiError("QUOTE_CLOSED", 409);
    const now = new Date();
    transaction.update(requestRef, {
      status: "closed",
      closedAt: now,
      updatedAt: now,
    });
  });
  const view = await getOwnQuoteRequest(uid, requestId);
  if (!view) throw new ApiError("NOT_FOUND", 404);
  return view;
}

async function getOwnQuoteRequest(uid: string, requestId: string): Promise<QuoteRequestView | null> {
  const snapshot = await getAdminDb().collection("quoteRequests").doc(requestId).get();
  if (!snapshot.exists) return null;
  const record = snapshot.data() as QuoteRequestRecord;
  if (record.bookerId !== uid) return null;
  return ownView(requestId, record);
}

export async function readQuoteRequestPhoto(
  uid: string,
  requestId: string,
): Promise<{ bytes: Uint8Array; contentType: ImageMimeType }> {
  const db = getAdminDb();
  const snapshot = await db.collection("quoteRequests").doc(requestId).get();
  if (!snapshot.exists) throw new ApiError("NOT_FOUND", 404);
  const record = snapshot.data() as QuoteRequestRecord;
  if (!record.photoPath || !record.photoContentType) throw new ApiError("NOT_FOUND", 404);
  if (record.bookerId !== uid) {
    const provider = await getProviderRecord(uid);
    if (!provider) throw new ApiError("NOT_FOUND", 404);
    const quote = await db
      .collection("quoteRequests")
      .doc(requestId)
      .collection("quotes")
      .doc(uid)
      .get();
    if (!quote.exists && !providerCanReach(provider, record)) {
      throw new ApiError("NOT_FOUND", 404);
    }
  }
  const image = await readImage(record.photoPath);
  if (!image) throw new ApiError("NOT_FOUND", 404);
  return { bytes: image.bytes, contentType: record.photoContentType };
}
