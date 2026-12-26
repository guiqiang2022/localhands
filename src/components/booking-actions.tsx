"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ApiClientError, apiRequest } from "@/lib/client/api";
import type { BookingView } from "@/lib/server/bookings";
import { useAuth } from "./auth-provider";
import { useI18n } from "./i18n-provider";
import { RescheduleBooking } from "./reschedule-booking";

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
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const cancelTriggerRef = useRef<HTMLButtonElement | null>(null);
  const keepBookingRef = useRef<HTMLButtonElement | null>(null);
  const wasConfirmingCancel = useRef(false);

  useEffect(() => {
    if (confirmingCancel) {
      keepBookingRef.current?.focus();
    } else if (wasConfirmingCancel.current) {
      cancelTriggerRef.current?.focus();
    }
    wasConfirmingCancel.current = confirmingCancel;
  }, [confirmingCancel]);

  async function run(
    action: string,
    extra: Record<string, string> = {},
  ): Promise<boolean> {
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
      return true;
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
      return false;
    } finally {
      setBusy(null);
    }
  }

  if (role === "booker") {
    if (!booking.canCancel && !booking.canReschedule) return null;
    return (
      <div className="booker-booking-actions">
        {booking.canReschedule && (
          <RescheduleBooking booking={booking} onChanged={onChanged} />
        )}
        {booking.canCancel && (
          <>
            <button
              ref={cancelTriggerRef}
              type="button"
              className="btn btn-danger btn-small"
              disabled={busy !== null}
              aria-expanded={confirmingCancel}
              aria-controls={`cancel-panel-${booking.id}`}
              onClick={() => setConfirmingCancel(true)}
            >
              {t.dashboard.cancelBooking}
            </button>
            {confirmingCancel && (
              <div
                id={`cancel-panel-${booking.id}`}
                className="cancel-confirmation"
                role="alertdialog"
                aria-labelledby={`cancel-title-${booking.id}`}
              >
                <p id={`cancel-title-${booking.id}`}>
                  {t.dashboard.cancelConfirm}
                </p>
                <div className="cancel-confirmation-actions">
                  <button
                    ref={keepBookingRef}
                    type="button"
                    className="btn btn-secondary btn-small"
                    disabled={busy !== null}
                    onClick={() => setConfirmingCancel(false)}
                  >
                    {t.dashboard.keepBooking}
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-small"
                    disabled={busy !== null}
                    onClick={() => {
                      void (async () => {
                        if (await run("cancel")) setConfirmingCancel(false);
                      })();
                    }}
                  >
                    {busy === "cancel"
                      ? t.dashboard.cancelling
                      : t.dashboard.confirmCancel}
                  </button>
                </div>
              </div>
            )}
          </>
        )}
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
