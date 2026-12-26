import { randomUUID } from "node:crypto";
import {
  MAX_PROFILE_BODY_BYTES,
  validateProviderInput,
} from "@/lib/domain/validation";
import {
  requireNonAnonymousUser,
  requireUser,
} from "@/lib/server/auth";
import { getAdminDb } from "@/lib/server/firebase-admin";
import { getDefaultGeocoder } from "@/lib/server/geocoder";
import { ApiError, jsonError } from "@/lib/server/http";
import { readFormDataBounded } from "@/lib/server/multipart";
import {
  DEFAULT_CURRENCY,
  getOwnProvider,
  getProviderRecord,
  type ProviderRecord,
  type ServiceRecord,
} from "@/lib/server/providers";
import {
  deleteImage,
  providerWorkPath,
  saveImage,
} from "@/lib/server/storage";
import { compressImageForStorage } from "@/lib/server/image-processing";
import { ensureUser } from "@/lib/server/users";
import type { ImageMimeType } from "@/lib/domain/image";

interface UploadedPhoto {
  clientKey: string;
  path: string;
  contentType: ImageMimeType;
}

function looksLikeFile(value: FormDataEntryValue | null): value is File {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as File).arrayBuffer === "function"
  );
}

export async function GET(request: Request) {
  try {
    const actor = await requireUser(request);
    return Response.json({ profile: await getOwnProvider(actor.uid) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PUT(request: Request) {
  try {
    const actor = await requireNonAnonymousUser(request);
    const form = await readProfileForm(request);

    const rawProfile = form.get("profile");
    if (typeof rawProfile !== "string") {
      throw new ApiError("INVALID_INPUT", 400, "profile");
    }
    let parsedProfile: unknown;
    try {
      parsedProfile = JSON.parse(rawProfile);
    } catch {
      throw new ApiError("INVALID_INPUT", 400, "profile");
    }
    const input = validateProviderInput(parsedProfile);

    const photoByClientKey = new Map<string, File>();
    for (const [key, value] of form.entries()) {
      if (!key.startsWith("photo:")) continue;
      const clientKey = key.slice("photo:".length);
      if (
        !clientKey ||
        photoByClientKey.has(clientKey) ||
        !looksLikeFile(value)
      ) {
        throw new ApiError("INVALID_INPUT", 400, "photo");
      }
      photoByClientKey.set(clientKey, value);
    }
    const clientKeys = new Set(input.services.map((service) => service.clientKey));
    for (const clientKey of photoByClientKey.keys()) {
      if (!clientKeys.has(clientKey)) {
        throw new ApiError("INVALID_INPUT", 400, "photo");
      }
    }

    const existingBefore = await getProviderRecord(actor.uid);
    if (existingBefore) {
      if (
        input.revision === null ||
        input.revision !== existingBefore.revision
      ) {
        throw new ApiError("PROFILE_CONFLICT", 409);
      }
    } else if (input.revision !== null) {
      throw new ApiError("PROFILE_CONFLICT", 409);
    }
    const existingById = new Map(
      (existingBefore?.services ?? []).map((service) => [service.id, service]),
    );
    for (const [index, service] of input.services.entries()) {
      if (service.id && !existingById.has(service.id)) {
        throw new ApiError("PROFILE_CONFLICT", 409);
      }
      const existingService = service.id
        ? existingById.get(service.id)
        : undefined;
      if (!photoByClientKey.has(service.clientKey) && !existingService) {
        throw new ApiError("PHOTO_REQUIRED", 400, `services.${index}.photo`);
      }
    }

    const geocoder = getDefaultGeocoder();
    const location = await geocoder.geocode(input.serviceAddress);
    if (!location) {
      throw new ApiError("ADDRESS_NOT_FOUND", 400, "serviceAddress");
    }
    const user = await ensureUser(actor);

    const uploaded: UploadedPhoto[] = [];
    try {
      for (const [index, service] of input.services.entries()) {
        const photo = photoByClientKey.get(service.clientKey);
        if (!photo) continue;
        const bytes = new Uint8Array(await photo.arrayBuffer());
        const prepared = await compressImageForStorage(
          bytes,
          photo.type,
          `services.${index}.photo`,
        );
        const path = providerWorkPath(actor.uid, prepared.contentType);
        await saveImage(path, prepared.bytes, prepared.contentType);
        uploaded.push({
          clientKey: service.clientKey,
          path,
          contentType: prepared.contentType,
        });
      }
    } catch (error) {
      await cleanupImages(uploaded);
      throw error;
    }
    const uploadedByKey = new Map(
      uploaded.map((photo) => [photo.clientKey, photo]),
    );

    const providerRef = getAdminDb().collection("providers").doc(actor.uid);
    let oldPathsToDelete: string[] = [];
    try {
      oldPathsToDelete = await getAdminDb().runTransaction(
        async (transaction) => {
          const currentSnapshot = await transaction.get(providerRef);
          const current = currentSnapshot.exists
            ? (currentSnapshot.data() as ProviderRecord)
            : null;
          if (current) {
            if (
              input.revision === null ||
              input.revision !== current.revision
            ) {
              throw new ApiError("PROFILE_CONFLICT", 409);
            }
          } else if (input.revision !== null) {
            throw new ApiError("PROFILE_CONFLICT", 409);
          }

          const currentById = new Map(
            (current?.services ?? []).map((service) => [service.id, service]),
          );
          for (const service of input.services) {
            if (service.id && !currentById.has(service.id)) {
              throw new ApiError("PROFILE_CONFLICT", 409);
            }
          }

          const now = new Date();
          const nextServices: ServiceRecord[] = input.services.map(
            (service, index) => {
              const currentService = service.id
                ? currentById.get(service.id)
                : undefined;
              const newPhoto = uploadedByKey.get(service.clientKey);
              const workPhotoPath =
                newPhoto?.path ?? currentService?.workPhotoPath;
              const workPhotoContentType =
                newPhoto?.contentType ?? currentService?.workPhotoContentType;
              if (!workPhotoPath || !workPhotoContentType) {
                throw new ApiError(
                  "PHOTO_REQUIRED",
                  400,
                  `services.${index}.photo`,
                );
              }
              return {
                id: currentService?.id ?? randomUUID(),
                category: service.category,
                ...(service.category === "other" && service.customCategory
                  ? { customCategory: service.customCategory }
                  : {}),
                serviceTitle: service.serviceTitle,
                description: service.description,
                priceCents: service.priceCents,
                currency: currentService?.currency ?? DEFAULT_CURRENCY,
                workPhotoPath,
                workPhotoContentType,
                serviceRadiusKm: service.serviceRadiusKm,
                availability: service.availability,
                ratingSum: currentService?.ratingSum ?? 0,
                ratingCount: currentService?.ratingCount ?? 0,
                ratingAvg: currentService?.ratingAvg ?? 0,
                createdAt: currentService?.createdAt ?? now,
                updatedAt: now,
              };
            },
          );

          const document: ProviderRecord = {
            uid: actor.uid,
            displayName: input.displayName,
            contactEmail: input.contactEmail,
            ...(input.contactPhone
              ? { contactPhone: input.contactPhone }
              : {}),
            locale: current?.locale ?? user.locale,
            serviceLocation: {
              input: input.serviceAddress,
              formattedAddress: location.formattedAddress,
              lat: location.lat,
              lng: location.lng,
            },
            locationPrecision: location.precision,
            services: nextServices,
            revision: (current?.revision ?? 0) + 1,
            createdAt: current?.createdAt ?? now,
            updatedAt: now,
          };
          transaction.set(providerRef, document);

          const keptPaths = new Set(
            nextServices.map((service) => service.workPhotoPath),
          );
          return (current?.services ?? [])
            .map((service) => service.workPhotoPath)
            .filter((path) => !keptPaths.has(path));
        },
      );
    } catch (error) {
      await cleanupImages(uploaded);
      throw error;
    }

    await Promise.all(
      oldPathsToDelete.map((path) =>
        deleteImage(path).catch(() => undefined),
      ),
    );
    return Response.json({ profile: await getOwnProvider(actor.uid) });
  } catch (error) {
    return jsonError(error);
  }
}

function readProfileForm(request: Request): Promise<FormData> {
  return readFormDataBounded(request, MAX_PROFILE_BODY_BYTES, "photo");
}

async function cleanupImages(photos: UploadedPhoto[]): Promise<void> {
  await Promise.all(
    photos.map((photo) => deleteImage(photo.path).catch(() => undefined)),
  );
}
