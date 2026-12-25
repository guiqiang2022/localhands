"use client";

import type { BookingView } from "@/lib/server/bookings";
import { formatCalendarDate, formatMoney } from "@/lib/i18n/format";
import { BookingActions } from "./booking-actions";
import { BookingPhoto } from "./booking-photo";
import { useI18n } from "./i18n-provider";

export function ProviderBookings({
  bookings,
  onChanged,
}: {
  bookings: BookingView[];
  onChanged: () => void;
}) {
  const { t, locale } = useI18n();

  if (bookings.length === 0) {
    return (
      <section className="empty-panel panel">
        <p>{t.dashboard.providerNoRequests}</p>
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
        const statusLabel =
          status === "pending"
            ? t.dashboard.status.providerPending
            : t.dashboard.status[status];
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
                    {booking.contact.bookerName}
                  </p>
                </div>
                <span className={`status-badge status-${status}`}>
                  {statusLabel}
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
              <section
                className="contact-block"
                aria-label={t.dashboard.contactTitle}
              >
                <h4>{t.dashboard.contactTitle}</h4>
                <dl className="booking-contact">
                  <div>
                    <dt>{t.dashboard.contactBookerName}</dt>
                    <dd>{booking.contact.bookerName}</dd>
                  </div>
                  <div>
                    <dt>{t.dashboard.contactPhone}</dt>
                    <dd>{booking.contact.phone}</dd>
                  </div>
                  <div>
                    <dt>{t.dashboard.doorNumberLabel}</dt>
                    <dd>{booking.contact.doorNumber}</dd>
                  </div>
                  <div>
                    <dt>{t.dashboard.contactAddress}</dt>
                    <dd>{booking.contact.address}</dd>
                  </div>
                  <div>
                    <dt>{t.dashboard.contactEmail}</dt>
                    <dd>{booking.contact.email}</dd>
                  </div>
                </dl>
              </section>
              {booking.contact.note && (
                <p className="booking-note">
                  <strong>{t.dashboard.noteFromBooker}:</strong>{" "}
                  {booking.contact.note}
                </p>
              )}
              {booking.hasPhoto && (
                <figure className="booking-photo-block">
                  <BookingPhoto
                    bookingId={booking.id}
                    alt={t.dashboard.bookingPhotoLabel}
                  />
                  <figcaption>{t.dashboard.bookingPhotoLabel}</figcaption>
                </figure>
              )}
              <BookingActions
                booking={booking}
                role="provider"
                onChanged={onChanged}
              />
            </article>
          </li>
        );
      })}
    </ul>
  );
}
