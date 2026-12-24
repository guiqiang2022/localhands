const SAFE_ORIGIN = "https://localhands.invalid";
const CONTROL_OR_BACKSLASH = /[\u0000-\u001f\u007f\\]/;

/**
 * Accept only a same-origin relative destination for post-sign-in navigation.
 * Decode up to three times so encoded slashes/backslashes cannot turn a path
 * into a network-path reference after another parser handles it.
 */
export function safeNextPath(value: string | null | undefined): string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > 2048 ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    CONTROL_OR_BACKSLASH.test(value)
  ) {
    return "/";
  }

  let decoded = value;
  for (let pass = 0; pass < 3; pass += 1) {
    if (decoded.startsWith("//") || CONTROL_OR_BACKSLASH.test(decoded)) {
      return "/";
    }
    try {
      const next = decodeURIComponent(decoded);
      if (next === decoded) break;
      decoded = next;
    } catch {
      return "/";
    }
  }
  if (decoded.startsWith("//") || CONTROL_OR_BACKSLASH.test(decoded)) {
    return "/";
  }

  try {
    const resolved = new URL(value, SAFE_ORIGIN);
    if (resolved.origin !== SAFE_ORIGIN) return "/";
  } catch {
    return "/";
  }
  return value;
}
