import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const PROJECT_ID = "demo-localhands";
const emulatorEnv = {
  GCLOUD_PROJECT: PROJECT_ID,
  FIREBASE_PROJECT_ID: PROJECT_ID,
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: PROJECT_ID,
  NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: `${PROJECT_ID}.firebasestorage.app`,
  FIREBASE_STORAGE_BUCKET: `${PROJECT_ID}.firebasestorage.app`,
  FIRESTORE_EMULATOR_HOST:
    process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8080",
  FIREBASE_AUTH_EMULATOR_HOST:
    process.env.FIREBASE_AUTH_EMULATOR_HOST ?? "127.0.0.1:9099",
  FIREBASE_STORAGE_EMULATOR_HOST:
    process.env.FIREBASE_STORAGE_EMULATOR_HOST ?? "127.0.0.1:9199",
  APP_TIMEZONE: "America/Toronto",
  APP_COUNTRY: "CA",
  BOOKING_LEAD_MINUTES: "60",
  APP_BASE_URL: "http://127.0.0.1:3000",
  GEOCODER_MODE: "fixture",
  MAIL_MODE: "outbox",
};

export default defineConfig({
  resolve: {
    alias: [
      {
        find: /^@\//,
        replacement: fileURLToPath(new URL("./src/", import.meta.url)),
      },
    ],
  },
  test: {
    environment: "node",
    include: ["tests/integration/**/*.test.ts"],
    pool: "threads",
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
    env: emulatorEnv,
  },
});
