export const PROJECT_ID = "demo-localhands";
export const APP_URL = "http://127.0.0.1:3000";
export const E2E_PASSWORD = "LocalHands-e2e-123";

export const PROVIDER_EMAIL = "maya.e2e@example.com";
export const BOOKER_EMAIL = "alex.e2e@example.com";
export const OTHER_BOOKER_EMAIL = "jordan.e2e@example.com";

export const E2E_ENV: Record<string, string> = {
  NEXT_PUBLIC_USE_EMULATORS: "1",
  NEXT_PUBLIC_FACEBOOK_LOGIN_ENABLED: "1",
  NEXT_PUBLIC_FIREBASE_API_KEY: "demo-api-key",
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: `${PROJECT_ID}.firebaseapp.com`,
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: PROJECT_ID,
  NEXT_PUBLIC_FIREBASE_APP_ID: "1:000000000000:web:0000000000000000000000",
  NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: `${PROJECT_ID}.firebasestorage.app`,
  NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL: "http://127.0.0.1:9099",
  GCLOUD_PROJECT: PROJECT_ID,
  FIREBASE_PROJECT_ID: PROJECT_ID,
  FIREBASE_STORAGE_BUCKET: `${PROJECT_ID}.firebasestorage.app`,
  FIRESTORE_EMULATOR_HOST: "127.0.0.1:8080",
  FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099",
  FIREBASE_STORAGE_EMULATOR_HOST: "127.0.0.1:9199",
  APP_TIMEZONE: "America/Toronto",
  APP_COUNTRY: "CA",
  BOOKING_LEAD_MINUTES: "60",
  APP_BASE_URL: APP_URL,
  GEOCODER_MODE: "fixture",
  MAIL_MODE: "outbox",
};

export function applyE2EEnv(): void {
  for (const [key, value] of Object.entries(E2E_ENV)) {
    process.env[key] = value;
  }
}
