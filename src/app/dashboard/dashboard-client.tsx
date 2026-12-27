"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { BookerBookings } from "@/components/booker-bookings";
import { useI18n } from "@/components/i18n-provider";
import { QuoteRequestsOwnerPanel } from "@/components/quote-request-dashboard";
import { apiRequest } from "@/lib/client/api";
import { interpolate } from "@/lib/i18n/format";
import type { BookingView } from "@/lib/server/bookings";
import type { QuoteRequestView } from "@/lib/server/quote-requests";

type DashboardView = "booker" | "quotes";

export function DashboardClient({
  initialView,
  appBaseUrl,
}: {
  initialView: DashboardView;
  appBaseUrl: string;
}) {
  const { t } = useI18n();
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="dashboard-page shell">
        <p role="status" className="loading-line">
          {t.common.loading}
        </p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="dashboard-page shell">
        <header className="page-heading">
          <p className="kicker">{t.nav.bookings}</p>
          <h1>{t.dashboard.title}</h1>
          <p className="page-lead">{t.dashboard.intro}</p>
        </header>
        <section className="panel sign-in-gate" aria-labelledby="dashboard-signin-title">
          <h2 id="dashboard-signin-title">{t.dashboard.signInTitle}</h2>
          <p>{t.dashboard.signInBody}</p>
          <Link
            href={`/sign-in?next=${encodeURIComponent("/dashboard")}`}
            className="btn btn-primary"
          >
            {t.dashboard.signInCta}
          </Link>
        </section>
      </div>
    );
  }

  return (
    <SignedInDashboard
      initialView={initialView}
      appBaseUrl={appBaseUrl}
    />
  );
}

function SignedInDashboard({
  initialView,
  appBaseUrl,
}: {
  initialView: DashboardView;
  appBaseUrl: string;
}) {
  const { t } = useI18n();
  const { getIdToken } = useAuth();
  const [view, setView] = useState<DashboardView>(initialView);
  const [bookerBookings, setBookerBookings] = useState<BookingView[] | null>(
    null,
  );
  const [quoteRequests, setQuoteRequests] = useState<QuoteRequestView[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const token = await getIdToken();
        const [booked, mine] = await Promise.all([
          apiRequest<{ bookings: BookingView[] }>("/api/bookings?role=booker", {
            token,
          }),
          apiRequest<{ requests: QuoteRequestView[] }>(
            "/api/quote-requests?scope=mine",
            { token },
          ),
        ]);
        if (!active) return;
        setBookerBookings(booked.bookings);
        setQuoteRequests(mine.requests);
        setError(false);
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
  }, [getIdToken, attempt]);

  function refresh() {
    setLoading(true);
    setAttempt((value) => value + 1);
  }

  if (error) {
    return (
      <div className="dashboard-page shell">
        <header className="page-heading">
          <p className="kicker">{t.nav.bookings}</p>
          <h1>{t.dashboard.title}</h1>
        </header>
        <section className="panel error-panel" role="alert">
          <h2>{t.dashboard.loadError}</h2>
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

  if (
    loading &&
    (bookerBookings === null ||
      quoteRequests === null)
  ) {
    return (
      <div className="dashboard-page shell">
        <header className="page-heading">
          <p className="kicker">{t.nav.bookings}</p>
          <h1>{t.dashboard.title}</h1>
        </header>
        <p role="status" className="loading-line">
          {t.dashboard.loading}
        </p>
      </div>
    );
  }

  const booked = bookerBookings ?? [];
  const quotes = quoteRequests ?? [];

  return (
    <div className="dashboard-page shell">
      <header className="page-heading">
        <p className="kicker">{t.nav.bookings}</p>
        <h1>{t.dashboard.title}</h1>
        <p className="page-lead">{t.dashboard.intro}</p>
      </header>

      <div className="dashboard-tabs" role="group" aria-label={t.nav.bookings}>
        <button
          type="button"
          className={`dashboard-tab${view === "booker" ? " is-active" : ""}`}
          aria-pressed={view === "booker"}
          onClick={() => setView("booker")}
        >
          {interpolate(t.dashboard.tabCount, {
            label: t.dashboard.bookerTab,
            count: booked.length,
          })}
        </button>
        <button
          type="button"
          className={`dashboard-tab${view === "quotes" ? " is-active" : ""}`}
          aria-pressed={view === "quotes"}
          onClick={() => setView("quotes")}
        >
          {interpolate(t.quoteRequest.tabMine, { count: quotes.length })}
        </button>
      </div>

      {loading && (
        <p role="status" className="loading-inline">
          {t.common.loading}
        </p>
      )}

      <div aria-busy={loading}>
        {view === "booker" ? (
          <BookerBookings
            bookings={booked}
            onChanged={refresh}
            shareBaseUrl={appBaseUrl}
          />
        ) : view === "quotes" ? (
          <QuoteRequestsOwnerPanel
            requests={quotes}
            onChanged={refresh}
          />
        ) : null}
      </div>
    </div>
  );
}
