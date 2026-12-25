import { randomUUID } from "node:crypto";
import { getAdminAuth } from "@/lib/server/firebase-admin";

export const PROJECT_ID = "demo-localhands";
const AUTH_EMULATOR = `http://${
  process.env.FIREBASE_AUTH_EMULATOR_HOST ?? "127.0.0.1:9099"
}`;
const FIRESTORE_EMULATOR = `http://${
  process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8080"
}`;

export async function resetEmulator(): Promise<void> {
  const responses = await Promise.all([
    fetch(
      `${FIRESTORE_EMULATOR}/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`,
      { method: "DELETE" },
    ),
    fetch(`${AUTH_EMULATOR}/emulator/v1/projects/${PROJECT_ID}/accounts`, {
      method: "DELETE",
    }),
  ]);
  for (const response of responses) {
    if (!response.ok) {
      throw new Error(
        `Emulator reset failed: ${response.status} ${await response.text()}`,
      );
    }
  }
}

export interface TestUser {
  uid: string;
  email: string;
  idToken: string;
  headers: Record<string, string>;
}

export async function signUpTestUser(
  displayName = "Alex Tester",
  email = `tester-${randomUUID()}@example.com`,
  password = "LocalHands-test-123",
): Promise<TestUser> {
  const user = await getAdminAuth().createUser({
    email,
    password,
    displayName,
  });

  const response = await fetch(
    `${AUTH_EMULATOR}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-api-key`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email,
        password,
        returnSecureToken: true,
      }),
    },
  );
  if (!response.ok) {
    throw new Error(
      `Could not sign in emulator test user: ${response.status} ${await response.text()}`,
    );
  }
  const body = (await response.json()) as { idToken: string };
  return {
    uid: user.uid,
    email,
    idToken: body.idToken,
    headers: {
      authorization: `Bearer ${body.idToken}`,
      "content-type": "application/json",
    },
  };
}

export async function signInAnonymousTestUser(): Promise<TestUser> {
  const response = await fetch(
    `${AUTH_EMULATOR}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-api-key`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ returnSecureToken: true }),
    },
  );
  if (!response.ok) {
    throw new Error(
      `Could not create emulator anonymous user: ${response.status} ${await response.text()}`,
    );
  }
  const body = (await response.json()) as {
    localId: string;
    idToken: string;
  };
  return {
    uid: body.localId,
    email: "",
    idToken: body.idToken,
    headers: {
      authorization: `Bearer ${body.idToken}`,
      "content-type": "application/json",
    },
  };
}
