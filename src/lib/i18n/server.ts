import { cookies, headers } from "next/headers";
import type { Locale } from "@/lib/domain/types";
import { LOCALE_COOKIE, resolveLocale } from "./resolve-locale";

export async function getServerLocale(): Promise<Locale> {
  const [cookieStore, headerStore] = await Promise.all([cookies(), headers()]);
  return resolveLocale(
    cookieStore.get(LOCALE_COOKIE)?.value,
    headerStore.get("accept-language"),
  );
}
