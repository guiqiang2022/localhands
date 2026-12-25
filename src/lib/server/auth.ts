import { ApiError } from "./http";
import { getAdminAuth } from "./firebase-admin";

export interface AuthActor {
  uid: string;
  isAnonymous: boolean;
  email?: string;
  displayName?: string;
  picture?: string;
}

export async function requireUser(request: Request): Promise<AuthActor> {
  const authorization = request.headers.get("authorization")?.trim();
  const match = authorization
    ? /^Bearer\s+(\S+)$/i.exec(authorization)
    : null;
  if (!match) throw new ApiError("UNAUTHENTICATED", 401);

  try {
    const decoded = await getAdminAuth().verifyIdToken(match[1]);
    return {
      uid: decoded.uid,
      isAnonymous: decoded.firebase?.sign_in_provider === "anonymous",
      ...(decoded.email ? { email: decoded.email } : {}),
      ...(decoded.name ? { displayName: decoded.name } : {}),
      ...(decoded.picture ? { picture: decoded.picture } : {}),
    };
  } catch {
    throw new ApiError("UNAUTHENTICATED", 401);
  }
}

export async function requireNonAnonymousUser(
  request: Request,
): Promise<AuthActor> {
  const actor = await requireUser(request);
  if (actor.isAnonymous) {
    throw new ApiError("RELOGIN_REQUIRED", 403);
  }
  return actor;
}
