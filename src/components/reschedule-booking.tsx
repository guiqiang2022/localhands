"use client";

import { useState } from "react";
import { ApiClientError, apiRequest } from "@/lib/client/api";
import type { Period } from "@/lib/domain/types";
import type { BookingView } from "@/lib/server/bookings";
import { useAuth } from "./auth-provider";
import { BookingCalendar } from "./booking-calendar";
import { useI18n } from "./i18n-provider";

export function RescheduleBooking({
  booking,
  onChanged,
}: {
  booking: BookingView;
  onChanged: () => void;
}) {
  const { t } = useI18n();
  const { getIdToken } = useAuth();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const panelId = `reschedule-${booking.id}`;

  async function reschedule(selection: { date: string; period: Period }) {
    setBusy(true);
    setError(null);
    try {
      const token = await getIdToken();
      await apiRequest(`/api/bookings/${booking.id}`, {
        method: "PATCH",
        token,
        body: { action: "reschedule", ...selection },
      });
      setOpen(false);
      onChanged();
    } catch (caught) {
      if (caught instanceof ApiClientError) {
        if (caught.code === "UNAUTHENTICATED") {
          setError(t.dashboard.actionAuth);
        } else if (
          caught.code === "SLOT_TAKEN" ||
          caught.code === "BOOKER_BUSY" ||
          caught.code === "DATE_IN_PAST" ||
          caught.code === "SLOT_NOT_OFFERED" ||
          caught.code === "SAME_SLOT"
        ) {
          setError(t.dashboard.rescheduleUnavailable);
        } else if (
          caught.code === "INVALID_TRANSITION" ||
          caught.code === "BOOKING_EXPIRED" ||
          caught.code === "RESCHEDULE_TOO_LATE"
        ) {
          setError(t.dashboard.actionExpired);
        } else {
          setError(t.dashboard.actionError);
        }
      } else {
        setError(t.dashboard.actionError);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="booking-reschedule">
      <button
        type="button"
        className="btn btn-secondary btn-small"
        aria-expanded={open}
        aria-controls={panelId}
        disabled={busy}
        onClick={() => {
          setOpen((current) => !current);
          setError(null);
        }}
      >
        {t.dashboard.changeTime}
      </button>
      {open && (
        <div id={panelId} className="booking-reschedule-panel">
          <p className="help">{t.dashboard.rescheduleHint}</p>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <BookingCalendar
            providerId={booking.providerId}
            serviceId={booking.serviceId}
            onTimeSelected={reschedule}
            actionLabel={
              busy
                ? t.dashboard.rescheduling
                : t.dashboard.rescheduleAction
            }
            busy={busy}
          />
        </div>
      )}
    </div>
  );
}
