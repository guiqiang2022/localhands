"use client";

import type { User } from "firebase/auth";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { useI18n } from "@/components/i18n-provider";
import { ProviderProfileForm } from "@/components/provider-profile-form";
import { ProviderShareCard } from "@/components/provider-share-card";
import { apiRequest } from "@/lib/client/api";
import type { OwnProviderProfile } from "@/lib/server/providers";

function ProviderProfileLoader({
  user,
  appBaseUrl,
}: {
  user: User;
  appBaseUrl: string;
}) {
  const { t } = useI18n();
  const { getIdToken } = useAuth();
  const [profile, setProfile] = useState<OwnProviderProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const token = await getIdToken();
        const result = await apiRequest<{
          profile: OwnProviderProfile | null;
        }>("/api/provider/profile", { token });
        if (active) {
          setProfile(result.profile);
          setLoading(false);
        }
      } catch {
        if (active) {
          setError(true);
          setLoading(false);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [getIdToken, attempt]);

  if (loading) {
    return (
      <div className="shell">
        <p role="status" className="loading-line">
          {t.providerForm.loading}
        </p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="provider-form-page shell">
        <section className="panel error-panel" role="alert">
          <h1>{t.providerForm.loadError}</h1>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setError(false);
              setLoading(true);
              setAttempt((value) => value + 1);
            }}
          >
            {t.common.retry}
          </button>
        </section>
      </div>
    );
  }

  return (
    <div className="provider-form-page shell">
      <header className="page-heading">
        <p className="kicker">{t.nav.offer}</p>
        <h1>{profile ? t.providerForm.pageEditTitle : t.providerForm.pageTitle}</h1>
        <p className="page-lead">
          {profile ? t.providerForm.editIntro : t.providerForm.pageIntro}
        </p>
      </header>
      <ProviderProfileForm
        initial={profile}
        user={user}
        onSaved={setProfile}
      />
      {profile && (
        <ProviderShareCard providerId={user.uid} appBaseUrl={appBaseUrl} />
      )}
    </div>
  );
}

export function ProviderOnboardingClient({
  appBaseUrl,
}: {
  appBaseUrl: string;
}) {
  const { t } = useI18n();
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="shell">
        <p role="status" className="loading-line">
          {t.common.loading}
        </p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="provider-form-page shell">
        <header className="page-heading">
          <p className="kicker">{t.nav.offer}</p>
          <h1>{t.providerForm.pageTitle}</h1>
          <p className="page-lead">{t.providerForm.pageIntro}</p>
        </header>
        <section className="panel sign-in-gate" aria-labelledby="provider-signin-title">
          <h2 id="provider-signin-title">{t.providerForm.signInTitle}</h2>
          <p>{t.providerForm.signInBody}</p>
          <Link
            href={`/sign-in?next=${encodeURIComponent("/provider/onboarding")}`}
            className="btn btn-primary"
          >
            {t.providerForm.signInCta}
          </Link>
        </section>
      </div>
    );
  }

  if (user.isAnonymous) {
    return (
      <div className="provider-form-page shell">
        <header className="page-heading">
          <p className="kicker">{t.nav.offer}</p>
          <h1>{t.providerForm.pageTitle}</h1>
          <p className="page-lead">{t.providerForm.pageIntro}</p>
        </header>
        <section
          className="panel sign-in-gate"
          aria-labelledby="provider-relogin-title"
        >
          <h2 id="provider-relogin-title">{t.auth.reloginTitle}</h2>
          <p>{t.auth.reloginBody}</p>
          <Link
            href={`/sign-in?next=${encodeURIComponent("/provider/onboarding")}`}
            className="btn btn-primary"
          >
            {t.auth.reloginCta}
          </Link>
        </section>
      </div>
    );
  }

  return <ProviderProfileLoader user={user} appBaseUrl={appBaseUrl} />;
}
