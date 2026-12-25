"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BookingRequestForm } from "@/components/booking-request-form";
import { useI18n } from "@/components/i18n-provider";
import { apiRequest } from "@/lib/client/api";
import type { PublicService } from "@/lib/domain/search";
import type { Period } from "@/lib/domain/types";

function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T12:00:00Z`);
  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}

type ProviderDetailResponse = {
  provider: { uid: string; displayName: string; services: PublicService[] };
};

export function BookingPageClient({
  providerId,
  serviceId,
  date,
  period: rawPeriod,
  origin,
}: {
  providerId: string;
  serviceId: string;
  date: string;
  period: string;
  origin: string;
}) {
  const { t } = useI18n();
  const period =
    rawPeriod === "morning" || rawPeriod === "afternoon"
      ? (rawPeriod as Period)
      : null;
  const valid = Boolean(period) && isValidDate(date) && Boolean(serviceId);
  const [service, setService] = useState<PublicService | null>(null);
  const [loading, setLoading] = useState(valid);
  const [error, setError] = useState(false);
  const [serviceMissing, setServiceMissing] = useState(false);

  useEffect(() => {
    if (!valid) return;
    let active = true;
    const query = origin ? `?origin=${encodeURIComponent(origin)}` : "";
    apiRequest<ProviderDetailResponse>(
      `/api/providers/${encodeURIComponent(providerId)}${query}`,
    )
      .then((result) => {
        if (!active) return;
        const selected = result.provider.services.find(
          (item) => item.serviceId === serviceId,
        );
        if (selected) setService(selected);
        else setServiceMissing(true);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setError(true);
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [providerId, serviceId, origin, valid]);

  const providerQuery = new URLSearchParams({ service: serviceId });
  if (origin) providerQuery.set("origin", origin);
  const providerHref = `/providers/${encodeURIComponent(providerId)}?${providerQuery.toString()}`;
  const returnParams = new URLSearchParams({
    serviceId,
    date,
    period: rawPeriod,
  });
  if (origin) returnParams.set("origin", origin);
  const returnTo = `/providers/${encodeURIComponent(providerId)}/book?${returnParams.toString()}`;

  return (
    <div className="booking-page shell">
      <Link href={providerHref} className="back-link">
        ← {t.booking.backToProvider}
      </Link>

      {(!valid || serviceMissing) && (
        <section className="panel error-panel" role="alert">
          <h1>{t.booking.invalidSlotTitle}</h1>
          <p>{t.booking.invalidSlotBody}</p>
          <Link href={providerHref} className="btn btn-primary">
            {t.booking.backToProvider}
          </Link>
        </section>
      )}

      {valid && loading && (
        <p role="status" className="loading-line">
          {t.common.loading}
        </p>
      )}

      {valid && error && (
        <section className="panel error-panel" role="alert">
          <h1>{t.booking.loadErrorTitle}</h1>
          <Link href={providerHref} className="btn btn-primary">
            {t.booking.backToProvider}
          </Link>
        </section>
      )}

      {valid && !loading && !error && service && period && (
        <>
          <header className="page-heading booking-heading">
            <p className="kicker">{t.calendar.selectedLabel}</p>
            <h1>{t.booking.pageTitle}</h1>
          </header>
          <BookingRequestForm
            service={service}
            date={date}
            period={period}
            origin={origin}
            returnTo={returnTo}
          />
        </>
      )}
    </div>
  );
}
