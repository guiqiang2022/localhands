import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BookingCalendar } from "@/components/booking-calendar";
import { StarRating } from "@/components/star-rating";
import { categoryLabel } from "@/lib/domain/categories";
import {
  formatDistanceKm,
  formatMoney,
  interpolate,
} from "@/lib/i18n/format";
import { getServerLocale } from "@/lib/i18n/server";
import { ApiError } from "@/lib/server/http";
import { getProviderDetail } from "@/lib/server/providers";
import { getMessages } from "@/messages";

function one(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function ProviderDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const origin = (one(query.origin) ?? "").trim();
  const locale = await getServerLocale();
  const t = getMessages(locale);

  let detail;
  try {
    detail = await getProviderDetail(id, origin || undefined);
  } catch (caught) {
    if (caught instanceof ApiError && caught.code === "PROVIDER_NOT_FOUND") {
      notFound();
    }
    if (caught instanceof ApiError && caught.code === "ADDRESS_NOT_FOUND") {
      try {
        detail = await getProviderDetail(id);
      } catch (inner) {
        if (
          inner instanceof ApiError &&
          inner.code === "PROVIDER_NOT_FOUND"
        ) {
          notFound();
        }
        throw inner;
      }
    } else {
      throw caught;
    }
  }

  const { provider, reviews } = detail;
  const category =
    provider.category === "other" && provider.customCategory?.trim()
      ? provider.customCategory
      : categoryLabel(locale, provider.category);
  const backHref = origin
    ? `/search?address=${encodeURIComponent(origin)}`
    : "/search";

  return (
    <div className="provider-page shell">
      <Link href={backHref} className="back-link">
        ← {t.providerDetail.backToSearch}
      </Link>

      <section className="provider-hero" aria-labelledby="provider-title">
        <div className="provider-photo">
          <Image
            src={provider.workPhotoUrl}
            alt={interpolate(t.providerDetail.workSampleAlt, {
              name: provider.displayName,
            })}
            width={820}
            height={640}
            sizes="(max-width: 900px) 100vw, 48vw"
            unoptimized
            priority
          />
        </div>
        <div className="provider-summary">
          <span className="tag">{category}</span>
          <h1 id="provider-title">{provider.serviceTitle}</h1>
          <p className="provider-byline">{provider.displayName}</p>
          <div className="provider-facts">
            <span className="provider-price">
              {formatMoney(provider.priceCents, provider.currency, locale)}
            </span>
            <StarRating
              rating={provider.ratingAvg}
              count={provider.ratingCount}
              locale={locale}
              t={t}
            />
            {typeof provider.distanceKm === "number" && (
              <span className="provider-distance">
                {interpolate(t.providerDetail.distanceFromSearch, {
                  distance: formatDistanceKm(provider.distanceKm, locale),
                })}
              </span>
            )}
          </div>
          <p className="provider-description">{provider.description}</p>
          <p className="provider-radius">
            {interpolate(t.providerDetail.serviceRadius, {
              km: provider.serviceRadiusKm,
            })}
          </p>
          <p className="provider-offline-note">
            {interpolate(t.providerDetail.offlineNote, {
              name: provider.displayName,
            })}
          </p>
        </div>
      </section>

      <section
        className="booking-section"
        aria-labelledby="choose-date-title"
      >
        <div className="section-heading">
          <h2 id="choose-date-title">{t.providerDetail.chooseTitle}</h2>
          <p>{t.providerDetail.chooseIntro}</p>
        </div>
        <BookingCalendar
          providerId={provider.uid}
          origin={origin || undefined}
        />
      </section>

      <section className="reviews-section" aria-labelledby="reviews-title">
        <div className="section-heading">
          <h2 id="reviews-title">{t.providerDetail.reviewsTitle}</h2>
        </div>
        {reviews.length === 0 ? (
          <p className="reviews-empty">{t.providerDetail.reviewsEmpty}</p>
        ) : (
          <ul className="review-list">
            {reviews.map((review, index) => (
              <li
                className="review-card"
                key={review.createdAt ?? `${review.reviewerName}-${index}`}
              >
                <div className="review-head">
                  <strong>{review.reviewerName}</strong>
                  <StarRating
                    rating={review.rating}
                    count={1}
                    locale={locale}
                    t={t}
                  />
                </div>
                {review.comment && (
                  <p className="review-comment">{review.comment}</p>
                )}
                {review.photoUrls.length > 0 && (
                  <ul className="review-photos">
                    {review.photoUrls.map((photoUrl) => (
                      <li key={photoUrl}>
                        <Image
                          src={photoUrl}
                          alt={interpolate(t.providerDetail.reviewPhotoAlt, {
                            name: review.reviewerName,
                          })}
                          width={220}
                          height={170}
                          sizes="180px"
                          unoptimized
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
