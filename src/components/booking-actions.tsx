"use client";

import { useState, type FormEvent } from "react";
import { ApiClientError, apiRequest } from "@/lib/client/api";
import type { BookingView } from "@/lib/server/bookings";
import { useAuth } from "./auth-provider";
import { useI18n } from "./i18n-provider";

export function BookingActions({
  booking,
  role,
  onChanged,
}: {
  booking: BookingView;
  role: "booker" | "provider";
  onChanged: () => void;
}) {
  const { t } = useI18n();
  const { getIdToken } = useAuth();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(action: string, extra: Record<string, string> = {}) {
    setBusy(action);
    setError(null);
    try {
      const token = await getIdToken();
      await apiRequest(`/api/bookings/${booking.id}`, {
        method: "PATCH",
        token,
        body: { action, ...extra },
      });
      onChanged();
    } catch (caught) {
      if (caught instanceof ApiClientError) {
        if (caught.code === "UNAUTHENTICATED") {
          setError(t.dashboard.actionAuth);
        } else if (
          caught.code === "BOOKING_EXPIRED" ||
          caught.code === "INVALID_TRANSITION" ||
          caught.code === "CANCEL_TOO_LATE"
        ) {
          setError(t.dashboard.actionExpired);
        } else {
          setError(t.dashboard.actionError);
        }
      } else {
        setError(t.dashboard.actionError);
      }
    } finally {
      setBusy(null);
    }
  }

  if (role === "booker") {
    if (!booking.canCancel) return null;
    return (
      <div className="booking-actions">
        <button
          type="button"
          className="btn btn-danger btn-small"
          disabled={busy !== null}
          onClick={() => void run("cancel")}
        >
          {busy === "cancel"
            ? t.dashboard.cancelling
            : t.dashboard.cancelBooking}
        </button>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
      </div>
    );
  }

  const canConfirm = booking.canConfirm;
  const canDecline = booking.canDecline;
  if (!canConfirm && !canDecline && !error) return null;

  async function handleConfirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const arrivalTime = String(data.get("arrivalTime") ?? "");
    if (!arrivalTime) return;
    await run("confirm", { arrivalTime });
  }

  return (
    <div className="booking-actions">
      {canConfirm && (
        <form className="arrival-form" onSubmit={handleConfirm}>
          <label className="label" htmlFor={`arrival-${booking.id}`}>
            {t.dashboard.arrivalSelectLabel}
          </label>
          <div className="arrival-row">
            <select
              id={`arrival-${booking.id}`}
              name="arrivalTime"
              className="select"
              defaultValue={booking.arrivalOptions[0]}
              disabled={busy !== null}
            >
              {booking.arrivalOptions.map((time) => (
                <option key={time} value={time}>
                  {time}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="btn btn-primary btn-small"
              disabled={busy !== null}
            >
              {busy === "confirm"
                ? t.dashboard.confirming
                : t.dashboard.confirmArrival}
            </button>
          </div>
          <p className="help">{t.dashboard.confirmHint}</p>
        </form>
      )}
      {canDecline && (
        <button
          type="button"
          className="btn btn-danger btn-small"
          disabled={busy !== null}
          onClick={() => void run("decline")}
        >
          {busy === "decline"
            ? t.dashboard.declining
            : t.dashboard.declineBooking}
        </button>
      )}
      {!canConfirm && canDecline && (
        <p className="help">{t.dashboard.noArrivalsLeft}</p>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
