"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { buildFacebookShareUrl } from "@/lib/facebook-share";
import {
  buildProviderPublicUrl,
  buildWhatsAppShareUrl,
  buildXShareUrl,
} from "@/lib/provider-share";
import { useI18n } from "./i18n-provider";

type CopyState = "idle" | "copied" | "error";

function subscribeToShareSupport() {
  return () => undefined;
}

function canUseNativeShare() {
  return typeof navigator.share === "function";
}

function serverShareSupport() {
  return false;
}

export function ProviderShareCard({
  providerId,
  appBaseUrl,
}: {
  providerId: string;
  appBaseUrl: string;
}) {
  const { t } = useI18n();
  const publicUrl = buildProviderPublicUrl(appBaseUrl, providerId);
  const [copyState, setCopyState] = useState<CopyState>("idle");
  const [nativeError, setNativeError] = useState<string | null>(null);
  const canNativeShare = useSyncExternalStore(
    subscribeToShareSupport,
    canUseNativeShare,
    serverShareSupport,
  );
  const inputRef = useRef<HTMLInputElement | null>(null);
  const resetTimer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (resetTimer.current !== null) {
        window.clearTimeout(resetTimer.current);
      }
    };
  }, []);

  function scheduleReset() {
    if (resetTimer.current !== null) {
      window.clearTimeout(resetTimer.current);
    }
    resetTimer.current = window.setTimeout(() => {
      setCopyState("idle");
      resetTimer.current = null;
    }, 2500);
  }

  async function copyLink() {
    setNativeError(null);
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopyState("copied");
    } catch {
      inputRef.current?.select();
      setCopyState("error");
    }
    scheduleReset();
  }

  async function nativeShare() {
    setNativeError(null);
    try {
      await navigator.share({
        title: t.dashboard.shareTitle,
        text: t.dashboard.shareMessage,
        url: publicUrl,
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setNativeError(t.dashboard.shareError);
    }
  }

  return (
    <section
      className="provider-share-card panel"
      aria-labelledby="provider-share-title"
    >
      <div>
        <p className="kicker">LocalHands</p>
        <h2 id="provider-share-title">{t.dashboard.shareTitle}</h2>
        <p className="provider-share-intro">{t.dashboard.shareIntro}</p>
      </div>
      <div className="provider-share-link">
        <label className="label" htmlFor="provider-share-public-link">
          {t.dashboard.shareLinkLabel}
        </label>
        <div className="provider-share-link-row">
          <input
            ref={inputRef}
            id="provider-share-public-link"
            className="input"
            type="url"
            readOnly
            value={publicUrl}
            onFocus={(event) => event.currentTarget.select()}
          />
          <button
            type="button"
            className="btn btn-secondary btn-small"
            onClick={() => void copyLink()}
          >
            {t.dashboard.copyLink}
          </button>
        </div>
        <p className="share-feedback" role="status">
          {copyState === "copied"
            ? t.dashboard.shareCopied
            : copyState === "error"
              ? t.dashboard.shareCopyError
              : ""}
        </p>
      </div>
      <div
        className="provider-share-actions"
        aria-label={t.dashboard.shareActionsLabel}
        role="group"
      >
        <a
          className="btn btn-secondary btn-small"
          href={buildFacebookShareUrl(publicUrl)}
          target="_blank"
          rel="noopener noreferrer"
        >
          {t.dashboard.shareFacebook}
        </a>
        <a
          className="btn btn-secondary btn-small"
          href={buildWhatsAppShareUrl(
            publicUrl,
            t.dashboard.shareMessage,
          )}
          target="_blank"
          rel="noopener noreferrer"
        >
          {t.dashboard.shareWhatsApp}
        </a>
        <a
          className="btn btn-secondary btn-small"
          href={buildXShareUrl(publicUrl, t.dashboard.shareMessage)}
          target="_blank"
          rel="noopener noreferrer"
        >
          {t.dashboard.shareX}
        </a>
        {canNativeShare && (
          <button
            type="button"
            className="btn btn-secondary btn-small"
            onClick={() => void nativeShare()}
          >
            {t.dashboard.shareNative}
          </button>
        )}
      </div>
      {nativeError && (
        <p className="form-error" role="alert">
          {nativeError}
        </p>
      )}
    </section>
  );
}
