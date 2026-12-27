"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { useAuth } from "@/components/auth-provider";
import { useI18n } from "@/components/i18n-provider";
import { ProviderBookings } from "@/components/provider-bookings";
import { NearbyQuoteRequestsPanel } from "@/components/quote-request-dashboard";
import { apiRequest } from "@/lib/client/api";
import { interpolate } from "@/lib/i18n/format";
import type { BookingView } from "@/lib/server/bookings";
import type { QuoteRequestView } from "@/lib/server/quote-requests";

type ServiceRequestView = "received" | "nearby";

export default function ServiceRequestsPage() {
  const { t } = useI18n();
  const { user, loading: authLoading, getIdToken } = useAuth();
  const [view, setView] = useState<ServiceRequestView>("received");
  const [providerStatus, setProviderStatus] = useState<boolean | null>(null);
  const [received, setReceived] = useState<BookingView[] | null>(null);
  const [nearby, setNearby] = useState<QuoteRequestView[] | null>(null);
  const [maxRadius, setMaxRadius] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!user) {
      return;
    }
    let active = true;
    void (async () => {
      setLoading(true);
      setError(false);
      try {
        const token = await getIdToken();
        const me = await apiRequest<{ isProvider: boolean }>("/api/me", { token });
        if (!active) return;
        setProviderStatus(me.isProvider);
        if (!me.isProvider) {
          setLoading(false);
          return;
        }
        const [bookings, quotes] = await Promise.all([
          apiRequest<{ bookings: BookingView[] }>("/api/bookings?role=provider", { token }),
          apiRequest<{ requests: QuoteRequestView[]; maxServiceRadiusKm: number }>(
            "/api/quote-requests?scope=nearby",
            { token },
          ),
        ]);
        if (!active) return;
        setReceived(bookings.bookings);
        setNearby(quotes.requests);
        setMaxRadius(quotes.maxServiceRadiusKm);
        setLoading(false);
      } catch {
        if (!active) return;
        setError(true);
        setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [user, getIdToken, attempt]);

  function refresh() {
    setAttempt((value) => value + 1);
  }

  if (authLoading) {
    return (
      <div className="dashboard-page shell">
        <p role="status" className="loading-line">{t.common.loading}</p>
      </div>
    );
  }
  if (!user) {
    return (
      <div className="dashboard-page shell">
        <header className="page-heading">
          <p className="kicker">{t.serviceRequests.kicker}</p>
          <h1>{t.serviceRequests.title}</h1>
          <p className="page-lead">{t.serviceRequests.lead}</p>
        </header>
        <section className="panel sign-in-gate" aria-labelledby="service-requests-signin">
          <h2 id="service-requests-signin">{t.dashboard.signInTitle}</h2>
          <p>{t.dashboard.signInBody}</p>
          <Link href={`/sign-in?next=${encodeURIComponent("/service-requests")}`} className="btn btn-primary">
            {t.dashboard.signInCta}
          </Link>
        </section>
      </div>
    );
  }
  if (user.isAnonymous) {
    return (
      <div className="dashboard-page shell">
        <header className="page-heading">
          <p className="kicker">{t.serviceRequests.kicker}</p>
          <h1>{t.serviceRequests.title}</h1>
          <p className="page-lead">{t.serviceRequests.lead}</p>
        </header>
        <section className="panel sign-in-gate" aria-labelledby="service-requests-relogin">
          <h2 id="service-requests-relogin">{t.auth.reloginTitle}</h2>
          <p>{t.auth.reloginBody}</p>
          <Link href={`/sign-in?next=${encodeURIComponent("/service-requests")}`} className="btn btn-primary">
            {t.auth.reloginCta}
          </Link>
        </section>
      </div>
    );
  }
  if (providerStatus === false) {
    return (
      <div className="dashboard-page shell">
        <header className="page-heading">
          <p className="kicker">{t.serviceRequests.kicker}</p>
          <h1>{t.serviceRequests.title}</h1>
          <p className="page-lead">{t.serviceRequests.lead}</p>
        </header>
        <section className="empty-panel panel">
          <h2>{t.dashboard.providerEmptyTitle}</h2>
          <p>{t.dashboard.providerEmptyBody}</p>
          <Link href="/provider/onboarding" className="btn btn-primary">{t.dashboard.offerSkills}</Link>
        </section>
      </div>
    );
  }
  if (error) {
    return (
      <div className="dashboard-page shell">
        <header className="page-heading">
          <p className="kicker">{t.serviceRequests.kicker}</p>
          <h1>{t.serviceRequests.title}</h1>
        </header>
        <section className="panel error-panel" role="alert">
          <h2>{t.dashboard.loadError}</h2>
          <button type="button" className="btn btn-secondary" onClick={() => setAttempt((value) => value + 1)}>
            {t.common.retry}
          </button>
        </section>
      </div>
    );
  }
  if (loading || received === null || nearby === null) {
    return (
      <div className="dashboard-page shell">
        <header className="page-heading">
          <p className="kicker">{t.serviceRequests.kicker}</p>
          <h1>{t.serviceRequests.title}</h1>
          <p className="page-lead">{t.serviceRequests.lead}</p>
        </header>
        <p role="status" className="loading-line">{t.common.loading}</p>
      </div>
    );
  }

  return (
    <div className="dashboard-page shell">
      <header className="page-heading">
        <p className="kicker">{t.serviceRequests.kicker}</p>
        <h1>{t.serviceRequests.title}</h1>
        <p className="page-lead">{t.serviceRequests.lead}</p>
      </header>
      <div className="dashboard-tabs" role="group" aria-label={t.serviceRequests.tabsLabel}>
        <button
          type="button"
          className={`dashboard-tab${view === "received" ? " is-active" : ""}`}
          aria-pressed={view === "received"}
          onClick={() => setView("received")}
        >
          {interpolate(t.dashboard.tabCount, { label: t.dashboard.providerTab, count: received.length })}
        </button>
        <button
          type="button"
          className={`dashboard-tab${view === "nearby" ? " is-active" : ""}`}
          aria-pressed={view === "nearby"}
          onClick={() => setView("nearby")}
        >
          {interpolate(t.quoteRequest.tabNearby, { count: nearby.length })}
        </button>
      </div>
      {loading ? <p role="status" className="loading-inline">{t.common.loading}</p> : null}
      {view === "received" ? (
        <ProviderBookings bookings={received} onChanged={refresh} />
      ) : (
        <NearbyQuoteRequestsPanel requests={nearby} maxServiceRadiusKm={maxRadius} onChanged={refresh} />
      )}
    </div>
  );
}
