"use client";

import {
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { ApiClientError, apiRequest } from "@/lib/client/api";
import { interpolate } from "@/lib/i18n/format";
import { useAuth } from "./auth-provider";
import { useI18n } from "./i18n-provider";

export function ReviewForm({
  bookingId,
  onReviewed,
}: {
  bookingId: string;
  onReviewed: () => void;
}) {
  const { t } = useI18n();
  const { getIdToken } = useAuth();
  const [rating, setRating] = useState<number | null>(null);
  const [comment, setComment] = useState("");
  const [photos, setPhotos] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  if (submitted) {
    return (
      <p className="reviewed-note" role="status">
        {t.dashboard.reviewed}
      </p>
    );
  }

  function handlePhotos(event: ChangeEvent<HTMLInputElement>) {
    setPhotos(Array.from(event.target.files ?? []));
    setError(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!rating) {
      setError(t.review.ratingRequired);
      return;
    }
    if (photos.length > 3) {
      setError(t.review.tooManyPhotos);
      return;
    }
    setSubmitting(true);
    try {
      const token = await getIdToken();
      const formData = new FormData();
      formData.set("rating", String(rating));
      if (comment.trim()) formData.set("comment", comment.trim());
      for (const photo of photos) formData.append("photos", photo);
      await apiRequest(`/api/bookings/${bookingId}/review`, {
        method: "POST",
        token,
        formData,
      });
      setSubmitted(true);
      onReviewed();
    } catch (caught) {
      if (caught instanceof ApiClientError) {
        if (caught.code === "REVIEW_EXISTS") setError(t.review.exists);
        else if (caught.code === "REVIEW_NOT_ELIGIBLE")
          setError(t.review.notEligible);
        else if (
          caught.code === "PAYLOAD_TOO_LARGE" ||
          (caught.code === "INVALID_INPUT" && caught.field === "photos")
        )
          setError(t.review.tooManyPhotos);
        else setError(t.review.error);
      } else {
        setError(t.review.error);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <details className="review-details">
      <summary>{t.dashboard.leaveReview}</summary>
      <form className="review-form" onSubmit={handleSubmit}>
        <h3>{t.review.title}</h3>
        <p className="review-intro">{t.review.intro}</p>
        <fieldset className="rating-field">
          <legend className="label">{t.review.ratingLabel}</legend>
          <div className="rating-options">
            {[5, 4, 3, 2, 1].map((value) => (
              <label
                key={value}
                className={`rating-option${rating === value ? " is-selected" : ""}`}
              >
                <input
                  className="visually-hidden"
                  type="radio"
                  name={`rating-${bookingId}`}
                  value={value}
                  checked={rating === value}
                  onChange={() => {
                    setRating(value);
                    setError(null);
                  }}
                />
                <span aria-hidden="true">★</span>
                <span aria-hidden="true">{value}</span>
                <span className="visually-hidden">
                  {interpolate(t.review.ratingOption, { rating: value })}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="field">
          <label className="label" htmlFor={`review-comment-${bookingId}`}>
            {t.review.commentLabel}
          </label>
          <textarea
            id={`review-comment-${bookingId}`}
            name="comment"
            className="textarea"
            maxLength={1000}
            placeholder={t.review.commentPlaceholder}
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            aria-describedby={`review-comment-help-${bookingId}`}
          />
          <span className="help" id={`review-comment-help-${bookingId}`}>
            {t.review.commentHelp}
          </span>
        </div>
        <div className="field">
          <span className="label">{t.review.photosLabel}</span>
          <label className="btn btn-secondary btn-small photo-button review-photo-button">
            {t.review.photosLabel}
            <input
              className="visually-hidden"
              type="file"
              name="photos"
              accept="image/jpeg,image/png,image/webp"
              multiple
              onChange={handlePhotos}
            />
          </label>
          <span className="help">{t.review.photosHelp}</span>
          <span className="help">
            {interpolate(t.review.photoCount, { count: photos.length })}
          </span>
        </div>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <button
          type="submit"
          className="btn btn-primary btn-small"
          disabled={submitting}
        >
          {submitting ? t.review.submitting : t.review.submit}
        </button>
      </form>
    </details>
  );
}
