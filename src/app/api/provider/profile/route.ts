import { validateProviderInput } from "@/lib/domain/validation";
import { requireUser } from "@/lib/server/auth";
import { getAdminDb } from "@/lib/server/firebase-admin";
import { getDefaultGeocoder } from "@/lib/server/geocoder";
import { ApiError, jsonError } from "@/lib/server/http";
import { readFormDataBounded } from "@/lib/server/multipart";
import {
  DEFAULT_CURRENCY,
  getOwnProvider,
  getProviderRecord,
  type ProviderRecord,
} from "@/lib/server/providers";
import {
  deleteImage,
  providerWorkPath,
  saveImage,
  validateImageBytes,
} from "@/lib/server/storage";
import { ensureUser } from "@/lib/server/users";
import type { ImageMimeType } from "@/lib/domain/image";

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
    const actor = await requireUser(request);
    const form = await readFormDataBounded(request, 6 * 1024 * 1024, "photo");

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

    const rawPhoto = form.get("photo");
    const photo = looksLikeFile(rawPhoto) ? rawPhoto : null;
    const existing = await getProviderRecord(actor.uid);
    if (!existing && !photo) {
      throw new ApiError("PHOTO_REQUIRED", 400, "photo");
    }

    const geocoder = getDefaultGeocoder();
    const location = await geocoder.geocode(input.serviceAddress);
    if (!location) {
      throw new ApiError("ADDRESS_NOT_FOUND", 400, "serviceAddress");
    }

    const user = await ensureUser(actor);
    let newPhotoPath: string | null = null;
    let newPhotoType: ImageMimeType | null = null;
    if (photo) {
      const bytes = new Uint8Array(await photo.arrayBuffer());
      newPhotoType = validateImageBytes(bytes, photo.type, "photo");
      newPhotoPath = providerWorkPath(actor.uid, newPhotoType);
      await saveImage(newPhotoPath, bytes, newPhotoType);
    }

    const { customCategory, serviceAddress, ...core } = input;
    const providerRef = getAdminDb().collection("providers").doc(actor.uid);
    let previousPhotoPath: string | null = null;
    try {
      previousPhotoPath = await getAdminDb().runTransaction(
        async (transaction) => {
          const currentSnapshot = await transaction.get(providerRef);
          const current = currentSnapshot.exists
            ? (currentSnapshot.data() as ProviderRecord)
            : null;
          if (!current && !newPhotoPath) {
            throw new ApiError("PHOTO_REQUIRED", 400, "photo");
          }

          const now = new Date();
          const document: ProviderRecord = {
            ...core,
            uid: actor.uid,
            locale: current?.locale ?? user.locale,
            ...(input.category === "other" && customCategory
              ? { customCategory }
              : {}),
            currency: DEFAULT_CURRENCY,
            workPhotoPath: newPhotoPath ?? current!.workPhotoPath,
            workPhotoContentType:
              newPhotoType ?? current!.workPhotoContentType,
            serviceLocation: {
              input: serviceAddress,
              formattedAddress: location.formattedAddress,
              lat: location.lat,
              lng: location.lng,
            },
            locationPrecision: location.precision,
            ratingSum: current?.ratingSum ?? 0,
            ratingCount: current?.ratingCount ?? 0,
            ratingAvg: current?.ratingAvg ?? 0,
            createdAt: current?.createdAt ?? now,
            updatedAt: now,
          };
          transaction.set(providerRef, document);
          return newPhotoPath ? (current?.workPhotoPath ?? null) : null;
        },
      );
    } catch (error) {
      if (newPhotoPath) await deleteImage(newPhotoPath).catch(() => undefined);
      throw error;
    }

    if (
      newPhotoPath &&
      previousPhotoPath &&
      previousPhotoPath !== newPhotoPath
    ) {
      await deleteImage(previousPhotoPath).catch(() => undefined);
    }

    return Response.json({ profile: await getOwnProvider(actor.uid) });
  } catch (error) {
    return jsonError(error);
  }
}
