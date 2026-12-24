"use client";

import { getApps, initializeApp } from "firebase/app";
import {
  connectAuthEmulator,
  getAuth,
  type Auth,
} from "firebase/auth";

let cachedAuth: Auth | null = null;

declare global {
  var __lhAuthEmulatorConnected: boolean | undefined;
}

export function getFirebaseAuth(): Auth {
  if (cachedAuth) return cachedAuth;

  const app =
    getApps()[0] ??
    initializeApp({
      apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? "demo-api-key",
      authDomain:
        process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ??
        "demo-localhands.firebaseapp.com",
      projectId:
        process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "demo-localhands",
      appId:
        process.env.NEXT_PUBLIC_FIREBASE_APP_ID ??
        "1:000000000000:web:0000000000000000000000",
      storageBucket:
        process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ??
        "demo-localhands.firebasestorage.app",
    });

  cachedAuth = getAuth(app);
  if (
    process.env.NEXT_PUBLIC_USE_EMULATORS === "1" &&
    !globalThis.__lhAuthEmulatorConnected
  ) {
    connectAuthEmulator(
      cachedAuth,
      process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL ??
        "http://127.0.0.1:9099",
      { disableWarnings: true },
    );
    globalThis.__lhAuthEmulatorConnected = true;
  }
  return cachedAuth;
}
