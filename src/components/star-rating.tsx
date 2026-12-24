import type { Locale } from "@/lib/domain/types";
import { interpolate } from "@/lib/i18n/format";
import type { Messages } from "@/messages";

export function StarRating({
  rating,
  count,
  locale,
  t,
}: {
  rating: number;
  count: number;
  locale: Locale;
  t: Messages;
}) {
  const summary =
    count > 0
      ? interpolate(
          count === 1 ? t.search.ratingSummaryOne : t.search.ratingSummary,
          { rating: rating.toFixed(1), count },
        )
      : t.search.noReviews;

  return (
    <span
      className={`star-rating${count === 0 ? " star-rating-empty" : ""}`}
      role="img"
      aria-label={summary}
      lang={locale}
    >
      {count > 0 ? (
        <>
          <span className="star-rating-star" aria-hidden="true">
            ★
          </span>
          <span className="star-rating-value" aria-hidden="true">
            {rating.toFixed(1)}
          </span>
          <span className="star-rating-count" aria-hidden="true">
            ({count})
          </span>
        </>
      ) : (
        <span className="star-rating-empty" aria-hidden="true">
          {t.search.noReviews}
        </span>
      )}
    </span>
  );
}
