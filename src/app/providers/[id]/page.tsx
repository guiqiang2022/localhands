import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BookingCalendar } from "@/components/booking-calendar";
import { StarRating } from "@/components/star-rating";
import { categoryLabel } from "@/lib/domain/categories";
import type { PublicService } from "@/lib/domain/search";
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
  const requestedService = (one(query.service) ?? "").trim();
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
  const selected =
    provider.services.find(
      (service) => service.serviceId === requestedService,
    ) ?? provider.services[0];
  if (!selected) notFound();
  const serviceReviews = reviews.filter(
    (review) => review.serviceId === selected.serviceId,
  );
  const category =
    selected.category === "other" && selected.customCategory?.trim()
      ? selected.customCategory
      : categoryLabel(locale, selected.category);
  const backHref = origin
    ? `/search?address=${encodeURIComponent(origin)}`
    : "/search";

  const searchFocused =
    Boolean(origin) &&
    provider.services.some(
      (service) => service.serviceId === requestedService,
    );
  const otherServices = provider.services.filter(
    (service) => service.serviceId !== selected.serviceId,
  );

  function selectHref(service: PublicService, focusService = false): string {
    const params = new URLSearchParams({ service: service.serviceId });
    if (origin) params.set("origin", origin);
    return `/providers/${provider.uid}?${params.toString()}${focusService ? "" : "#availability"}`;
  }

  function renderServiceCard(
    service: PublicService,
    focusService = false,
  ) {
    const active = service.serviceId === selected.serviceId;
    const serviceCategory =
      service.category === "other" && service.customCategory?.trim()
        ? service.customCategory
        : categoryLabel(locale, service.category);
    return (
      <li key={service.serviceId}>
        <Link
          href={selectHref(service, focusService)}
          className={`service-picker-card${active ? " is-selected" : ""}`}
          aria-current={active ? "true" : undefined}
        >
          <span className="service-picker-photo">
            <Image
              src={service.workPhotoUrl}
              alt={interpolate(t.providerDetail.serviceCardPhotoAlt, {
                service: service.serviceTitle,
              })}
              width={420}
              height={260}
              sizes="(max-width: 720px) 100vw, 220px"
              unoptimized
            />
          </span>
          <span className="tag">{serviceCategory}</span>
          <strong className="service-picker-title">
            {service.serviceTitle}
          </strong>
          <span className="service-picker-description">
            {service.description}
          </span>
          <span className="service-picker-meta">
            {formatMoney(service.priceCents, service.currency, locale)} ·{" "}
            {service.serviceRadiusKm} km
          </span>
          <StarRating
            rating={service.ratingAvg}
            count={service.ratingCount}
            locale={locale}
            t={t}
          />
          {active && (
            <span className="service-picker-selected">
              {t.providerDetail.selectedService}
            </span>
          )}
        </Link>
      </li>
    );
  }

  return (
    <div className="provider-page shell">
      <Link href={backHref} className="back-link">
        ← {t.providerDetail.backToSearch}
      </Link>

      {!searchFocused && (
        <section
          className="provider-services"
          aria-labelledby="provider-services-title"
        >
          <div className="section-heading">
            <p className="kicker">{t.providerDetail.serviceListTitle}</p>
            <h2 id="provider-services-title">
              {interpolate(t.providerDetail.serviceListLabel, {
                name: provider.displayName,
              })}
            </h2>
            <p>{t.providerDetail.serviceListHint}</p>
          </div>
          <ul
            className="service-picker-list"
            aria-label={interpolate(t.providerDetail.serviceListLabel, {
              name: provider.displayName,
            })}
          >
            {provider.services.map((service) => renderServiceCard(service))}
          </ul>
        </section>
      )}

      <section className="provider-hero" aria-labelledby="provider-title">
        <div className="provider-photo">
          <Image
            src={selected.workPhotoUrl}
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
          <h1 id="provider-title">{selected.serviceTitle}</h1>
          <p className="provider-byline">{provider.displayName}</p>
          <div className="provider-facts">
            <span className="provider-price">
              {formatMoney(selected.priceCents, selected.currency, locale)}
            </span>
            <StarRating
              rating={selected.ratingAvg}
              count={selected.ratingCount}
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
          <p className="provider-description">{selected.description}</p>
          <p className="provider-radius">
            {interpolate(t.providerDetail.serviceRadius, {
              km: selected.serviceRadiusKm,
            })}
          </p>
          <p className="provider-offline-note">
            {interpolate(t.providerDetail.offlineNote, {
              name: provider.displayName,
            })}
          </p>
        </div>
      </section>

      {searchFocused && otherServices.length > 0 && (
        <details
          key={selected.serviceId}
          className="provider-more-services"
        >
          <summary>
            {interpolate(t.providerDetail.otherServices, {
              count: otherServices.length,
            })}
          </summary>
          <ul className="service-picker-list">
            {otherServices.map((service) =>
              renderServiceCard(service, true),
            )}
          </ul>
        </details>
      )}

      <section
        id="availability"
        className="booking-section"
        aria-labelledby="choose-date-title"
      >
        <div className="section-heading">
          <h2 id="choose-date-title">{t.providerDetail.chooseTitle}</h2>
          <p>{t.providerDetail.chooseIntro}</p>
        </div>
        <BookingCalendar
          key={selected.serviceId}
          providerId={provider.uid}
          serviceId={selected.serviceId}
          origin={origin || undefined}
        />
      </section>

      <section
        id="reviews"
        className="reviews-section"
        aria-labelledby="reviews-title"
      >
        <div className="section-heading">
          <p className="kicker">{selected.serviceTitle}</p>
          <h2 id="reviews-title">{t.providerDetail.reviewsTitle}</h2>
        </div>
        {serviceReviews.length === 0 ? (
          <p className="reviews-empty">{t.providerDetail.reviewsEmpty}</p>
        ) : (
          <ul className="review-list">
            {serviceReviews.map((review, index) => (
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
                {review.beforePhotoUrl && review.photoUrls.length > 0 ? (
                  <>
                    <div className="review-comparison">
                      <figure className="review-comparison-item">
                        <Image
                          src={review.beforePhotoUrl}
                          alt={t.providerDetail.beforePhotoAlt}
                          width={360}
                          height={260}
                          sizes="(max-width: 640px) 100vw, 280px"
                          unoptimized
                        />
                        <figcaption>
                          {t.providerDetail.beforePhotoLabel}
                        </figcaption>
                      </figure>
                      <figure className="review-comparison-item">
                        <Image
                          src={review.photoUrls[0]}
                          alt={t.providerDetail.afterPhotoAlt}
                          width={360}
                          height={260}
                          sizes="(max-width: 640px) 100vw, 280px"
                          unoptimized
                        />
                        <figcaption>
                          {t.providerDetail.afterPhotoLabel}
                        </figcaption>
                      </figure>
                    </div>
                    {review.photoUrls.length > 1 && (
                      <ul className="review-photos">
                        {review.photoUrls.slice(1).map((photoUrl) => (
                          <li key={photoUrl}>
                            <Image
                              src={photoUrl}
                              alt={interpolate(
                                t.providerDetail.reviewPhotoAlt,
                                { name: review.reviewerName },
                              )}
                              width={220}
                              height={170}
                              sizes="180px"
                              unoptimized
                            />
                          </li>
                        ))}
                      </ul>
                    )}
                  </>
                ) : (
                  review.photoUrls.length > 0 && (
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
                  )
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
