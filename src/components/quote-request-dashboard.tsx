"use client";

import { useEffect, useState } from "react";

import { useAuth } from "@/components/auth-provider";
import { useI18n } from "@/components/i18n-provider";
import { ApiClientError, apiRequest } from "@/lib/client/api";
import { normalizeBudgetToCents } from "@/lib/domain/quote-requests";
import { formatDistanceKm, formatMoney, interpolate } from "@/lib/i18n/format";
import type {
  QuoteRequestView,
  QuoteView,
} from "@/lib/server/quote-requests";

function postedDate(value: string | null, locale: "en" | "zh"): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(locale === "zh" ? "zh-CN" : "en-CA", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

function ProtectedQuotePhoto({
  requestId,
  alt,
}: {
  requestId: string;
  alt: string;
}) {
  const { getIdToken } = useAuth();
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    void getIdToken()
      .then((token) =>
        fetch(`/api/quote-requests/${encodeURIComponent(requestId)}/photo`, {
          headers: { authorization: `Bearer ${token}` },
          cache: "no-store",
        }),
      )
      .then((response) => (response.ok ? response.blob() : null))
      .then((blob) => {
        if (!active || !blob) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch(() => undefined);
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [getIdToken, requestId]);
  if (!url) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img className="quote-photo" src={url} alt={alt} />
  );
}

function statusLabel(request: QuoteRequestView, t: ReturnType<typeof useI18n>["t"]) {
  if (request.status === "awarded") return t.quoteRequest.statusAwarded;
  if (request.status === "closed") return t.quoteRequest.statusClosed;
  return t.quoteRequest.statusOpen;
}

function VisitTimes({ request }: { request: QuoteRequestView }) {
  const { t } = useI18n();
  const availability = request.availability;
  if (!availability) return <p className="help">{t.quoteRequest.visitTimesEmpty}</p>;
  const windows = (["weekday", "weekend"] as const)
    .filter((dayType) => availability[dayType].enabled)
    .map((dayType) => `${dayType === "weekday" ? t.providerForm.weekday : t.providerForm.weekend}: ${availability[dayType].start}–${availability[dayType].end}`);
  return (
    <div className="quote-visit-times quote-card-meta">
      <strong>{t.quoteRequest.visitTimesTitle}:</strong>
      {windows.length > 0 ? windows.map((text) => <span key={text}>{text}</span>) : <span>{t.quoteRequest.visitTimesEmpty}</span>}
    </div>
  );
}

function quoteStatusLabel(status: QuoteView["status"], t: ReturnType<typeof useI18n>["t"]) {
  if (status === "selected") return t.quoteRequest.selectedLabel;
  if (status === "not_selected") return t.quoteRequest.notSelectedLabel;
  return t.quoteRequest.submittedLabel;
}

function ownerError(caught: unknown, t: ReturnType<typeof useI18n>["t"]): string {
  if (caught instanceof ApiClientError) {
    if (caught.code === "QUOTE_CLOSED") return t.quoteRequest.quoteClosed;
    if (caught.code === "QUOTE_NOT_FOUND" || caught.code === "NOT_FOUND") {
      return t.quoteRequest.quoteNotFound;
    }
    if (caught.code === "UNAUTHENTICATED") return t.auth.reloginTitle;
  }
  return t.common.error;
}

function OwnerQuoteCard({
  request,
  onChanged,
}: {
  request: QuoteRequestView;
  onChanged: () => void;
}) {
  const { t, locale } = useI18n();
  const { getIdToken } = useAuth();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmClose, setConfirmClose] = useState(false);
  const [confirmSelect, setConfirmSelect] = useState<string | null>(null);
  const quotes = request.quotes ?? [];

  async function patch(body: Record<string, unknown>, key: string) {
    setBusy(key);
    setError(null);
    try {
      const token = await getIdToken();
      await apiRequest(`/api/quote-requests/${encodeURIComponent(request.id)}`, {
        method: "PATCH",
        token,
        body,
      });
      setConfirmClose(false);
      setConfirmSelect(null);
      onChanged();
    } catch (caught) {
      setError(ownerError(caught, t));
    } finally {
      setBusy(null);
    }
  }

  return (
    <article className="panel quote-card">
      <div className="quote-card-head">
        <div>
          <p className="kicker">{t.quoteRequest.ownerTitle}</p>
          <h2 className="quote-card-title">{request.title}</h2>
        </div>
        <span className={`quote-status${request.status === "open" ? " is-open" : request.status === "awarded" ? " is-awarded" : ""}`}>
          {statusLabel(request, t)}
        </span>
      </div>
      <div className="quote-card-meta">
        <span><strong>{t.quoteRequest.budgetLabel}:</strong> {formatMoney(request.budgetCents, request.currency, locale)}</span>
        <span><strong>{t.quoteRequest.postedLabel}:</strong> {postedDate(request.createdAt, locale)}</span>
        <span>{quotes.length === 1 ? t.quoteRequest.quotesCountOne : interpolate(t.quoteRequest.quotesCount, { count: quotes.length })}</span>
      </div>
      <p className="quote-card-description">{request.description}</p>
      <VisitTimes request={request} />
      {request.hasPhoto ? <ProtectedQuotePhoto requestId={request.id} alt={request.title} /> : null}
      {quotes.length === 0 ? (
        <p className="help">{t.quoteRequest.noQuotes}</p>
      ) : (
        <ul className="quote-list" aria-label={t.quoteRequest.quotesCount.replace("{count}", String(quotes.length))}>
          {quotes.map((quote) => (
            <li key={quote.id} className={`quote-list-item${quote.status === "selected" ? " is-selected" : ""}`}>
              <div className="quote-card-head">
                <h3>{quote.providerName || quote.providerId}</h3>
                <span className="quote-status">{quoteStatusLabel(quote.status, t)}</span>
              </div>
              <p className="quote-amount">{formatMoney(quote.amountCents, quote.currency, locale)}</p>
              {quote.message ? <p className="quote-message">{quote.message}</p> : null}
              {quote.providerContact ? (
                <div className="quote-contact-block">
                  <strong>{t.quoteRequest.providerContactTitle}</strong>
                  <span><a href={`mailto:${quote.providerContact.email}`}>{quote.providerContact.email}</a></span>
                  {quote.providerContact.phone ? <span><a href={`tel:${quote.providerContact.phone}`}>{quote.providerContact.phone}</a></span> : null}
                </div>
              ) : null}
              {request.status === "open" ? (
                <button type="button" className="btn btn-secondary" disabled={busy !== null} onClick={() => { setConfirmSelect(quote.id); setError(null); }}>
                  {t.quoteRequest.selectQuote}
                </button>
              ) : null}
              {confirmSelect === quote.id && request.status === "open" ? (
                <div className="quote-inline-confirm" role="group" aria-label={t.quoteRequest.confirmSelectTitle}>
                  <strong>{t.quoteRequest.confirmSelectTitle}</strong>
                  <p>{t.quoteRequest.confirmSelectBody}</p>
                  <div className="quote-card-actions">
                    <button type="button" className="btn btn-primary" disabled={busy !== null} onClick={() => void patch({ action: "selectQuote", quoteId: quote.id }, "select")}>
                      {busy === "select" ? t.quoteRequest.selecting : t.quoteRequest.confirmSelect}
                    </button>
                    <button type="button" className="btn btn-secondary" disabled={busy !== null} onClick={() => setConfirmSelect(null)}>
                      {t.quoteRequest.keepChoosing}
                    </button>
                  </div>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {request.status === "open" ? (
        confirmClose ? (
          <div className="quote-inline-confirm" role="group" aria-label={t.quoteRequest.confirmCloseTitle}>
            <strong>{t.quoteRequest.confirmCloseTitle}</strong>
            <p>{t.quoteRequest.confirmCloseBody}</p>
            <div className="quote-card-actions">
              <button type="button" className="btn btn-danger" disabled={busy !== null} onClick={() => void patch({ action: "close" }, "close")}>
                {busy === "close" ? t.quoteRequest.closing : t.quoteRequest.confirmClose}
              </button>
              <button type="button" className="btn btn-secondary" disabled={busy !== null} onClick={() => setConfirmClose(false)}>
                {t.quoteRequest.keepOpen}
              </button>
            </div>
          </div>
        ) : (
          <div><button type="button" className="btn btn-danger" onClick={() => { setConfirmClose(true); setConfirmSelect(null); setError(null); }}>{t.quoteRequest.closeRequest}</button></div>
        )
      ) : null}
      {error ? <p className="form-error" role="alert">{error}</p> : null}
    </article>
  );
}

export function QuoteRequestsOwnerPanel({
  requests,
  onChanged,
}: {
  requests: QuoteRequestView[];
  onChanged: () => void;
}) {
  const { t } = useI18n();
  return (
    <section aria-label={t.quoteRequest.ownerTitle} className="quote-dashboard">
      <div className="section-heading">
        <h2>{t.quoteRequest.ownerTitle}</h2>
        <p>{t.quoteRequest.ownerIntro}</p>
      </div>
      {requests.length === 0 ? (
        <div className="empty-panel panel">
          <h3>{t.quoteRequest.emptyMineTitle}</h3>
          <p>{t.quoteRequest.emptyMineBody}</p>
        </div>
      ) : (
        <div className="quote-card-list">
          {requests.map((request) => (
            <OwnerQuoteCard key={request.id} request={request} onChanged={onChanged} />
          ))}
        </div>
      )}
    </section>
  );
}

function nearbyError(caught: unknown, t: ReturnType<typeof useI18n>["t"]): string {
  if (caught instanceof ApiClientError) {
    if (caught.code === "QUOTE_CLOSED") return t.quoteRequest.quoteClosed;
    if (caught.code === "OUTSIDE_QUOTE_AREA") return t.quoteRequest.quoteOutsideArea;
    if (caught.code === "NOT_FOUND" || caught.code === "NOT_A_PROVIDER") {
      return t.quoteRequest.quoteNotFound;
    }
    if (caught.code === "INVALID_INPUT") return t.quoteRequest.quoteInvalidAmount;
  }
  return t.quoteRequest.quoteError;
}

function NearbyQuoteCard({
  request,
  onChanged,
}: {
  request: QuoteRequestView;
  onChanged: () => void;
}) {
  const { t, locale } = useI18n();
  const { getIdToken } = useAuth();
  const existing = request.myQuote;
  const [amount, setAmount] = useState(existing ? (existing.amountCents / 100).toFixed(2) : "");
  const [message, setMessage] = useState(existing?.message ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const assigned = request.status === "awarded" && request.contact !== null;

  async function submitQuote(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSaved(false);
    const amountCents = normalizeBudgetToCents(amount);
    if (amountCents === null) {
      setError(t.quoteRequest.quoteInvalidAmount);
      return;
    }
    setBusy(true);
    try {
      const token = await getIdToken();
      await apiRequest(`/api/quote-requests/${encodeURIComponent(request.id)}/quotes`, {
        method: "POST",
        token,
        body: { amountCents, ...(message.trim() ? { message: message.trim() } : {}) },
      });
      setSaved(true);
      onChanged();
    } catch (caught) {
      setError(nearbyError(caught, t));
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="panel quote-card quote-nearby-card">
      <div className="quote-card-head">
        <div>
          <p className="kicker">{request.serviceArea}</p>
          <h2 className="quote-card-title">{request.title}</h2>
        </div>
        <span className={`quote-status${request.status === "open" ? " is-open" : " is-awarded"}`}>
          {statusLabel(request, t)}
        </span>
      </div>
      <div className="quote-card-meta">
        <span><strong>{t.quoteRequest.budgetLabel}:</strong> {formatMoney(request.budgetCents, request.currency, locale)}</span>
        {typeof request.distanceKm === "number" ? <span>{formatDistanceKm(request.distanceKm, locale)}</span> : null}
        <span><strong>{t.quoteRequest.postedLabel}:</strong> {postedDate(request.createdAt, locale)}</span>
      </div>
      <p className="quote-card-description">{request.description}</p>
      <VisitTimes request={request} />
      {request.hasPhoto ? <ProtectedQuotePhoto requestId={request.id} alt={request.title} /> : null}
      {assigned && request.contact ? (
        <div className="quote-contact-block">
          <strong>{t.quoteRequest.bookerContactTitle}</strong>
          <p>{t.quoteRequest.contactAfterSelection}</p>
          <span>{request.contact.bookerName}</span>
          <a href={`mailto:${request.contact.email}`}>{request.contact.email}</a>
          {request.contact.phone ? <a href={`tel:${request.contact.phone}`}>{request.contact.phone}</a> : null}
          <span>{request.contact.address}{request.contact.doorNumber ? ` · ${request.contact.doorNumber}` : ""}</span>
          {request.contact.note ? <span>{t.booking.note}: {request.contact.note}</span> : null}
        </div>
      ) : null}
      {existing && !assigned ? (
        <p className="help">
          {t.quoteRequest.yourQuote}: <strong>{formatMoney(existing.amountCents, existing.currency, locale)}</strong> · {t.quoteRequest.submittedLabel}
        </p>
      ) : null}
      {!assigned ? <p className="help">{t.quoteRequest.contactHidden}</p> : null}
      {request.status === "open" ? (
        <form className="quote-form-inline" onSubmit={(event) => void submitQuote(event)} noValidate>
          <h3>{existing ? t.quoteRequest.updateQuote : t.quoteRequest.yourQuote}</h3>
          <div className="quote-form-grid">
            <div className="field">
              <label className="label" htmlFor={`quote-amount-${request.id}`}>{t.quoteRequest.quoteAmount}</label>
              <input id={`quote-amount-${request.id}`} className="input" inputMode="decimal" value={amount} onChange={(event) => { setAmount(event.target.value); setSaved(false); }} placeholder={t.quoteRequest.quoteAmountPlaceholder} required />
            </div>
            <div className="field">
              <label className="label" htmlFor={`quote-message-${request.id}`}>{t.quoteRequest.quoteMessage}</label>
              <textarea id={`quote-message-${request.id}`} className="textarea" value={message} onChange={(event) => { setMessage(event.target.value); setSaved(false); }} maxLength={500} placeholder={t.quoteRequest.quoteMessagePlaceholder} />
              <span className="help">{t.quoteRequest.quoteMessageHelp}</span>
            </div>
          </div>
          {error ? <p className="form-error" role="alert">{error}</p> : null}
          {saved ? <p role="status" className="form-success-inline">{t.quoteRequest.quoteSaved}</p> : null}
          <div className="quote-card-actions">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? t.quoteRequest.sendingQuote : existing ? t.quoteRequest.updateQuote : t.quoteRequest.sendQuote}
            </button>
          </div>
        </form>
      ) : null}
    </article>
  );
}

export function NearbyQuoteRequestsPanel({
  requests,
  maxServiceRadiusKm,
  onChanged,
}: {
  requests: QuoteRequestView[];
  maxServiceRadiusKm: number;
  onChanged: () => void;
}) {
  const { t } = useI18n();
  return (
    <section aria-label={t.quoteRequest.nearbyTitle} className="quote-dashboard">
      <div className="section-heading">
        <h2>{t.quoteRequest.nearbyTitle}</h2>
        <p>{interpolate(t.quoteRequest.nearbyIntro, { km: maxServiceRadiusKm })}</p>
      </div>
      {requests.length === 0 ? (
        <div className="empty-panel panel">
          <h3>{t.quoteRequest.nearbyEmptyTitle}</h3>
          <p>{t.quoteRequest.nearbyEmptyBody}</p>
        </div>
      ) : (
        <div className="quote-card-list">
          {requests.map((request) => (
            <NearbyQuoteCard key={request.id} request={request} onChanged={onChanged} />
          ))}
        </div>
      )}
    </section>
  );
}
