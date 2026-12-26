"use client";

import Link from "next/link";
import type { BookingView } from "@/lib/server/bookings";
import { buildPublicReviewUrl } from "@/lib/facebook-share";
import {
  formatCalendarDate,
  formatMoney,
  interpolate,
} from "@/lib/i18n/format";
import { BookingActions } from "./booking-actions";
import { BookingPhoto } from "./booking-photo";
import { useI18n } from "./i18n-provider";
import { ReviewForm } from "./review-form";

export function BookerBookings({
  bookings,
  onChanged,
  shareBaseUrl,
}: {
  bookings: BookingView[];
  onChanged: () => void;
  shareBaseUrl: string;
}) {
  const { t, locale } = useI18n();

  if (bookings.length === 0) {
    return (
      <section className="empty-panel panel">
        <h2>{t.dashboard.bookerEmptyTitle}</h2>
        <p>{t.dashboard.bookerEmptyBody}</p>
        <Link href="/search" className="btn btn-primary">
          {t.dashboard.findHelp}
        </Link>
      </section>
    );
  }

  return (
    <ul className="booking-list">
      {bookings.map((booking) => {
        const status =
          booking.status === "pending" && booking.expired
            ? "expired"
            : booking.status;
        const periodLabel =
          booking.period === "morning"
            ? t.common.morning
            : t.common.afternoon;
        return (
          <li key={booking.id}>
            <article className="booking-card">
              <div className="booking-card-head">
                <div>
                  <p className="kicker">
                    {formatCalendarDate(booking.date, locale)} · {periodLabel}
                  </p>
                  <h3>{booking.serviceSnapshot.title}</h3>
                  <p className="booking-card-provider">
                    {booking.serviceSnapshot.providerName}
                  </p>
                </div>
                <span className={`status-badge status-${status}`}>
                  {t.dashboard.status[status]}
                </span>
              </div>
              <dl className="booking-facts-inline">
                <div>
                  <dt>{t.dashboard.priceLabel}</dt>
                  <dd>
                    {formatMoney(
                      booking.serviceSnapshot.priceCents,
                      booking.serviceSnapshot.currency,
                      locale,
                    )}
                  </dd>
                </div>
                <div>
                  <dt>{t.dashboard.arrivalLabel}</dt>
                  <dd>
                    {booking.arrivalTime ??
                      (status === "expired"
                        ? "—"
                        : booking.status === "pending"
                          ? t.dashboard.arrivalPending
                          : "—")}
                  </dd>
                </div>
              </dl>
              {booking.providerContact && (
                <section
                  className="contact-block provider-contact-block"
                  aria-labelledby={`provider-contact-title-${booking.id}`}
                >
                  <h4 id={`provider-contact-title-${booking.id}`}>
                    {t.dashboard.providerContactTitle}
                  </h4>
                  <dl className="booking-contact">
                    <div>
                      <dt>{t.dashboard.providerContactName}</dt>
                      <dd>{booking.providerContact.name}</dd>
                    </div>
                    <div>
                      <dt>{t.dashboard.contactEmail}</dt>
                      <dd>
                        <a href={`mailto:${booking.providerContact.email}`}>
                          {booking.providerContact.email}
                        </a>
                      </dd>
                    </div>
                    {booking.providerContact.phone && (
                      <div>
                        <dt>{t.dashboard.contactPhone}</dt>
                        <dd>
                          <a
                            href={`tel:${booking.providerContact.phone.replace(
                              /[^+\d]/g,
                              "",
                            )}`}
                          >
                            {booking.providerContact.phone}
                          </a>
                        </dd>
                      </div>
                    )}
                  </dl>
                  <p className="help">{t.dashboard.providerContactHint}</p>
                </section>
              )}
              <p className="booking-ref">
                {interpolate(t.dashboard.bookingRef, { id: booking.id })}
              </p>
              {booking.hasPhoto && (
                <figure className="booking-photo-block">
                  <BookingPhoto
                    bookingId={booking.id}
                    alt={t.dashboard.bookingPhotoLabel}
                  />
                  <figcaption>{t.dashboard.bookingPhotoLabel}</figcaption>
                </figure>
              )}
              <div className="booking-card-actions">
                <BookingActions
                  booking={booking}
                  role="booker"
                  onChanged={onChanged}
                />
                <Link
                  href={`/providers/${booking.providerId}?service=${encodeURIComponent(booking.serviceId)}`}
                  className="result-detail-link booking-service-link"
                >
                  {t.dashboard.viewService}
                </Link>
              </div>
              {booking.canReview && (
                <ReviewForm
                  bookingId={booking.id}
                  shareUrl={buildPublicReviewUrl(
                    shareBaseUrl,
                    booking.providerId,
                    booking.serviceId,
                  )}
                  onReviewed={onChanged}
                />
              )}
              {booking.reviewed && (
                <p className="reviewed-note">{t.dashboard.reviewed}</p>
              )}
            </article>
          </li>
        );
      })}
    </ul>
  );
}
