import Image from "next/image";
import Link from "next/link";
import { categoryLabel } from "@/lib/domain/categories";
import type { SearchResult } from "@/lib/domain/search";
import type { Locale } from "@/lib/domain/types";
import {
  formatDistanceKm,
  formatMoney,
  interpolate,
} from "@/lib/i18n/format";
import type { Messages } from "@/messages";
import { StarRating } from "./star-rating";

export function SearchResultCard({
  result,
  searchAddress,
  locale,
  t,
}: {
  result: SearchResult;
  searchAddress: string;
  locale: Locale;
  t: Messages;
}) {
  const category =
    result.category === "other" && result.customCategory?.trim()
      ? result.customCategory
      : categoryLabel(locale, result.category);
  const href = `/providers/${result.providerId}?service=${encodeURIComponent(result.serviceId)}&origin=${encodeURIComponent(searchAddress)}`;

  return (
    <article className="result-card">
      <div className="result-card-media">
        <Image
          src={result.workPhotoUrl}
          alt={interpolate(t.search.cardPhotoAlt, { name: result.displayName })}
          width={420}
          height={300}
          sizes="(max-width: 760px) 100vw, 270px"
          unoptimized
          className="result-card-image"
        />
      </div>
      <div className="result-card-body">
        <div className="result-card-meta">
          <span className="tag">{category}</span>
          <span className="result-distance">
            {formatDistanceKm(result.distanceKm, locale)}
          </span>
        </div>
        <h3 className="result-title">
          <Link href={href}>{result.serviceTitle}</Link>
        </h3>
        <p className="result-byline">{result.displayName}</p>
        <p className="result-description">{result.description}</p>
        <div className="result-card-footer">
          <span className="result-price">
            {formatMoney(result.priceCents, result.currency, locale)}
          </span>
          <StarRating
            rating={result.ratingAvg}
            count={result.ratingCount}
            locale={locale}
            t={t}
          />
          <Link href={href} className="result-detail-link">
            {t.search.viewDetails}
          </Link>
        </div>
      </div>
    </article>
  );
}
