import type { Locale } from "@/lib/domain/types";
import type { AuthActor } from "./auth";
import { getAdminDb } from "./firebase-admin";

export interface UserDto {
  uid: string;
  displayName: string;
  email: string | null;
  photoUrl: string | null;
  locale: Locale;
  createdAt: string | null;
  updatedAt: string | null;
}

type UserDocument = Omit<UserDto, "createdAt" | "updatedAt"> & {
  createdAt: unknown;
  updatedAt: unknown;
};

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

function toUserDto(data: UserDocument): UserDto {
  return {
    uid: data.uid,
    displayName: data.displayName,
    email: data.email ?? null,
    photoUrl: data.photoUrl ?? null,
    locale: data.locale,
    createdAt: isoDate(data.createdAt),
    updatedAt: isoDate(data.updatedAt),
  };
}

export async function ensureUser(actor: AuthActor): Promise<UserDto> {
  const db = getAdminDb();
  const ref = db.collection("users").doc(actor.uid);

  const data = await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (snapshot.exists) {
      return snapshot.data() as UserDocument;
    }

    const now = new Date();
    const email = actor.email ?? null;
    const displayName =
      actor.displayName?.trim() || email?.split("@")[0] || "Neighbour";
    const created: UserDocument = {
      uid: actor.uid,
      displayName,
      email,
      photoUrl: actor.picture ?? null,
      locale: "en",
      createdAt: now,
      updatedAt: now,
    };
    transaction.set(ref, created);
    return created;
  });

  return toUserDto(data);
}

export async function updateUserLocale(
  uid: string,
  locale: Locale,
): Promise<UserDto> {
  const db = getAdminDb();
  const ref = db.collection("users").doc(uid);
  const providerRef = db.collection("providers").doc(uid);
  const data = await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists) throw new Error("User document disappeared.");
    const provider = await transaction.get(providerRef);
    const now = new Date();
    transaction.update(ref, { locale, updatedAt: now });
    if (provider.exists) transaction.update(providerRef, { locale });
    return {
      ...(snapshot.data() as UserDocument),
      locale,
      updatedAt: now,
    };
  });
  return toUserDto(data);
}
