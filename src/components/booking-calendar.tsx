"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { apiRequest } from "@/lib/client/api";
import type { Period } from "@/lib/domain/types";
import { formatCalendarDate, interpolate } from "@/lib/i18n/format";
import type { ProviderMonthAvailability } from "@/lib/server/availability-service";
import { useI18n } from "./i18n-provider";

function shiftMonth(month: string, delta: number): string {
  const [year, monthNumber] = month.split("-").map(Number);
  const next = new Date(Date.UTC(year, monthNumber - 1 + delta, 1));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}`;
}

function monthLabel(month: string, locale: "en" | "zh"): string {
  return new Intl.DateTimeFormat(locale === "zh" ? "zh-CN" : "en-CA", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${month}-01T12:00:00Z`));
}

function monthCells(month: string): Array<string | null> {
  const [year, monthNumber] = month.split("-").map(Number);
  const firstWeekday = new Date(Date.UTC(year, monthNumber - 1, 1)).getUTCDay();
  const lead = (firstWeekday + 6) % 7;
  const totalDays = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const cells: Array<string | null> = Array.from({ length: lead }, () => null);
  for (let day = 1; day <= totalDays; day += 1) {
    cells.push(`${month}-${String(day).padStart(2, "0")}`);
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

const PERIODS: Period[] = ["morning", "afternoon"];

export function BookingCalendar({
  providerId,
  serviceId,
  origin,
  onTimeSelected,
  actionLabel,
  busy = false,
}: {
  providerId: string;
  serviceId: string;
  origin?: string;
  onTimeSelected?: (selection: {
    date: string;
    period: Period;
  }) => void | Promise<void>;
  actionLabel?: string;
  busy?: boolean;
}) {
  const { locale, t } = useI18n();
  const [requestedMonth, setRequestedMonth] = useState<string | null>(null);
  const [data, setData] = useState<ProviderMonthAvailability | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState<{
    date: string;
    period: Period;
  } | null>(null);

  useEffect(() => {
    let active = true;
    const query = new URLSearchParams({ serviceId });
    if (requestedMonth) query.set("month", requestedMonth);
    apiRequest<ProviderMonthAvailability>(
      `/api/providers/${encodeURIComponent(providerId)}/availability?${query.toString()}`,
    )
      .then((result) => {
        if (!active) return;
        setData(result);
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
  }, [providerId, serviceId, requestedMonth, attempt]);

  function changeMonth(delta: number) {
    if (!data) return;
    setSelected(null);
    setData(null);
    setError(false);
    setLoading(true);
    setRequestedMonth(shiftMonth(data.month, delta));
  }

  function retry() {
    setError(false);
    setLoading(true);
    setAttempt((value) => value + 1);
  }

  if (loading && !data) {
    return (
      <div className="calendar-card panel" aria-busy="true">
        <p role="status">{t.calendar.loading}</p>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="calendar-card panel">
        <p className="form-error" role="alert">
          {t.providerDetail.calendarLoadError}
        </p>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={retry}
        >
          {t.common.retry}
        </button>
      </div>
    );
  }

  if (!data) return null;

  const periodLabels: Record<Period, string> = {
    morning: t.common.morning,
    afternoon: t.common.afternoon,
  };
  const shortPeriodLabels: Record<Period, string> = {
    morning: t.calendar.morningShort,
    afternoon: t.calendar.afternoonShort,
  };
  const cells = monthCells(data.month);
  const todayMonth = data.today.slice(0, 7);
  const maxMonth = data.maxDate.slice(0, 7);
  const canGoPrevious = data.month > todayMonth;
  const canGoNext = shiftMonth(data.month, 1) <= maxMonth;
  const hasAvailable = Object.values(data.days).some((day) =>
    PERIODS.some((period) => day.periods[period] === "available"),
  );
  const selectedText = selected
    ? `${formatCalendarDate(selected.date, locale)} · ${
        periodLabels[selected.period]
      }`
    : null;
  const bookHref = selected
    ? `/providers/${encodeURIComponent(providerId)}/book?serviceId=${encodeURIComponent(serviceId)}&date=${
        selected.date
      }&period=${selected.period}${
        origin ? `&origin=${encodeURIComponent(origin)}` : ""
      }`
    : null;

  return (
    <div className="calendar-card panel">
      <div className="calendar-head">
        <button
          type="button"
          className="calendar-nav"
          onClick={() => changeMonth(-1)}
          disabled={!canGoPrevious}
          aria-label={t.calendar.previousMonth}
        >
          ←
        </button>
        <h3 aria-live="polite">{monthLabel(data.month, locale)}</h3>
        <button
          type="button"
          className="calendar-nav"
          onClick={() => changeMonth(1)}
          disabled={!canGoNext}
          aria-label={t.calendar.nextMonth}
        >
          →
        </button>
      </div>

      <div className="calendar-weekdays" aria-hidden="true">
        {t.calendar.weekdays.map((weekday) => (
          <span key={weekday}>{weekday}</span>
        ))}
      </div>
      <ol className="calendar-grid">
        {cells.map((date, index) => {
          if (!date) {
            return (
              <li
                key={`blank-${index}`}
                className="calendar-day calendar-day-blank"
                aria-hidden="true"
              />
            );
          }
          const day = data.days[date];
          const dateLabel = formatCalendarDate(date, locale);
          const hasOpenPeriod = PERIODS.some(
            (period) => day?.periods[period] === "available",
          );
          return (
            <li
              key={date}
              className={`calendar-day${
                hasOpenPeriod ? "" : " calendar-day-quiet"
              }`}
              data-date={date}
            >
              <span
                className={`calendar-date${
                  date === data.today ? " calendar-today" : ""
                }`}
                aria-hidden="true"
              >
                {Number(date.slice(-2))}
              </span>
              <div className="calendar-periods">
                {PERIODS.map((period) => {
                  const state = day?.periods[period] ?? "unavailable";
                  if (state === "unavailable") return null;
                  if (state === "booked") {
                    return (
                      <button
                        key={period}
                        type="button"
                        className="calendar-period calendar-period-booked"
                        disabled
                        aria-label={interpolate(
                          t.calendar.periodBookedLabel,
                          { date: dateLabel, period: periodLabels[period] },
                        )}
                      >
                        <span className="period-label-full">
                          {t.calendar.booked}
                        </span>
                        <span className="period-label-short" aria-hidden="true">
                          {t.calendar.bookedShort}
                        </span>
                      </button>
                    );
                  }
                  const active =
                    selected?.date === date && selected.period === period;
                  return (
                    <button
                      key={period}
                      type="button"
                      className={`calendar-period calendar-period-available${
                        active ? " is-selected" : ""
                      }`}
                      aria-pressed={active}
                      aria-label={interpolate(
                        t.calendar.periodButtonLabel,
                        { date: dateLabel, period: periodLabels[period] },
                      )}
                      onClick={() =>
                        setSelected((current) =>
                          current?.date === date && current.period === period
                            ? null
                            : { date, period },
                        )
                      }
                    >
                      <span className="period-label-full">
                        {periodLabels[period]}
                      </span>
                      <span className="period-label-short" aria-hidden="true">
                        {shortPeriodLabels[period]}
                      </span>
                    </button>
                  );
                })}
              </div>
            </li>
          );
        })}
      </ol>

      {!hasAvailable && (
        <p className="calendar-month-empty">{t.calendar.monthEmpty}</p>
      )}

      <div className="calendar-summary" aria-live="polite">
        <div>
          <p className="kicker">{t.calendar.selectedLabel}</p>
          <p className="calendar-selected-text">
            {selectedText ?? t.calendar.selectedEmpty}
          </p>
        </div>
        {onTimeSelected && selected ? (
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={() => void onTimeSelected(selected)}
          >
            {actionLabel ?? t.calendar.continue}
          </button>
        ) : bookHref ? (
          <Link href={bookHref} className="btn btn-primary">
            {t.calendar.continue}
          </Link>
        ) : null}
      </div>
    </div>
  );
}
