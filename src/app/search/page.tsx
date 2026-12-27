import Link from "next/link";
import { SearchForm } from "@/components/search-form";
import { SearchResultCard } from "@/components/search-result-card";
import { ApiError } from "@/lib/server/http";
import {
  type SearchResponse,
  searchNearby,
} from "@/lib/server/search-service";
import { getServerLocale } from "@/lib/i18n/server";
import { interpolate } from "@/lib/i18n/format";
import { getMessages } from "@/messages";

function one(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function errorMessage(
  error: { code: string; field?: string },
  t: ReturnType<typeof getMessages>,
): string {
  if (error.code === "ADDRESS_NOT_FOUND") return t.search.addressNotFound;
  if (error.field === "address") return t.search.addressMissing;
  if (error.field === "radiusKm") return t.search.radiusInvalid;
  return t.search.searchError;
}

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const address = (one(params.address) ?? "").trim();
  const q = (one(params.q) ?? "").trim();
  const rawRadius = one(params.radiusKm);
  const radiusKm = rawRadius === undefined ? 10 : Number(rawRadius);

  const locale = await getServerLocale();
  const t = getMessages(locale);
  let data: SearchResponse | null = null;
  let error: { code: string; field?: string } | null = null;

  if (address) {
    try {
      data = await searchNearby(address, radiusKm, q);
    } catch (caught) {
      if (caught instanceof ApiError) {
        error = { code: caught.code, field: caught.field };
      } else {
        console.error("Search failed", caught);
        error = { code: "SEARCH_ERROR" };
      }
    }
  }

  const count = data?.results.length ?? 0;
  const quoteParams = new URLSearchParams({ address });
  if (q) quoteParams.set("q", q);
  const quoteHref = `/requests/new?${quoteParams.toString()}`;

  return (
    <div className="search-page shell">
      <header className="page-heading search-heading">
        <p className="kicker">{t.search.kicker}</p>
        <h1>{t.search.title}</h1>
        <p className="page-lead">{t.search.subtitle}</p>
      </header>

      <SearchForm
        variant="page"
        initial={{
          address,
          radiusKm: rawRadius ?? "10",
          q,
        }}
      />

      {!address && (
        <section className="idle-panel panel" aria-labelledby="search-start-title">
          <span className="idle-index" aria-hidden="true">
            ⌖
          </span>
          <div>
            <h2 id="search-start-title">{t.search.noQueryTitle}</h2>
            <p>{t.search.noQueryBody}</p>
            <p className="demo-hint">{t.search.demoHint}</p>
          </div>
        </section>
      )}

      {address && error && (
        <section className="error-panel panel" role="alert">
          <h2>{t.search.errorTitle}</h2>
          <p>{errorMessage(error, t)}</p>
          <p className="demo-hint">{t.search.demoHint}</p>
        </section>
      )}

      {address && data && (
        <section className="search-results" aria-labelledby="results-heading">
          <div className="results-heading-row">
            <div>
              <p className="kicker">{t.search.resultsTitle}</p>
              <h2 id="results-heading">
                {count === 1
                  ? t.search.resultsCountOne
                  : interpolate(t.search.resultsCount, { count })}
              </h2>
            </div>
            <p className="results-origin">
              {interpolate(t.search.originLabel, {
                address: data.origin.formattedAddress,
              })}
            </p>
          </div>

          {count === 0 ? (
            <div className="empty-panel panel">
              <h3>{t.search.emptyTitle}</h3>
              <p>{t.search.emptyBody}</p>
              <div className="search-empty-actions">
                <Link href={quoteHref} className="btn btn-primary">
                  {t.search.askQuoteCta}
                </Link>
                <Link
                  href="/provider/onboarding"
                  className="btn btn-secondary"
                >
                  {t.search.emptyCta}
                </Link>
              </div>
            </div>
          ) : (
            <ol className="result-list" aria-label={t.search.resultListLabel}>
              {data.results.map((result) => (
                <li key={`${result.providerId}:${result.serviceId}`}>
                  <SearchResultCard
                    result={result}
                    searchAddress={address}
                    locale={locale}
                    t={t}
                  />
                </li>
              ))}
            </ol>
          )}
        </section>
      )}
    </div>
  );
}
