"use client";

import { useState } from "react";
import { apiRequest } from "@/lib/client/api";
import { LOCALE_COOKIE } from "@/lib/i18n/resolve-locale";
import { useAuth } from "./auth-provider";
import { useI18n } from "./i18n-provider";

export function LanguageSwitch() {
  const { locale, t } = useI18n();
  const { user, getIdToken } = useAuth();
  const [busy, setBusy] = useState(false);

  async function switchLocale() {
    const next = locale === "en" ? "zh" : "en";
    setBusy(true);
    document.cookie = `${LOCALE_COOKIE}=${next}; Path=/; Max-Age=31536000; SameSite=Lax`;
    if (user) {
      try {
        const token = await getIdToken();
        await apiRequest("/api/me", {
          method: "PATCH",
          token,
          body: { locale: next },
        });
      } catch {
        // The UI still switches; the next authenticated page can retry later.
      }
    }
    window.location.reload();
  }

  return (
    <button
      type="button"
      className="language-switch"
      onClick={switchLocale}
      disabled={busy}
      aria-label={
        locale === "en"
          ? t.language.switchToChinese
          : t.language.switchToEnglish
      }
    >
      {locale === "en" ? "中文" : "English"}
    </button>
  );
}
