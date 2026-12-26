"use client";

import Image from "next/image";
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { ApiClientError, apiRequest } from "@/lib/client/api";
import { buildFacebookShareUrl } from "@/lib/facebook-share";
import { interpolate } from "@/lib/i18n/format";
import { useAuth } from "./auth-provider";
import { useI18n } from "./i18n-provider";

const MAX_RESULT_PHOTO_BYTES = 5 * 1024 * 1024;
const RESULT_PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

export function ReviewForm({
  bookingId,
  shareUrl,
  onReviewed,
}: {
  bookingId: string;
  shareUrl: string;
  onReviewed: () => void;
}) {
  const { t } = useI18n();
  const { getIdToken } = useAuth();
  const [rating, setRating] = useState<number | null>(null);
  const [comment, setComment] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [shareToFacebook, setShareToFacebook] = useState(true);
  const previewUrl = useRef<string | null>(null);
  const photoInput = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    };
  }, []);

  if (submitted) {
    return (
      <p className="reviewed-note" role="status">
        {t.dashboard.reviewed}
      </p>
    );
  }

  function handlePhotoChange(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    const file = files[0] ?? null;
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    previewUrl.current = null;
    if (
      files.length > 1 ||
      (file &&
        (file.size > MAX_RESULT_PHOTO_BYTES ||
          (file.type !== "" && !RESULT_PHOTO_TYPES.includes(file.type))))
    ) {
      setPhoto(null);
      setPhotoPreview(null);
      setError(t.review.photoError);
      event.target.value = "";
      return;
    }
    if (!file) {
      setPhoto(null);
      setPhotoPreview(null);
      setError(null);
      return;
    }
    const url = URL.createObjectURL(file);
    previewUrl.current = url;
    setPhoto(file);
    setPhotoPreview(url);
    setError(null);
  }

  function removePhoto() {
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    previewUrl.current = null;
    setPhoto(null);
    setPhotoPreview(null);
    if (photoInput.current) photoInput.current.value = "";
    setError(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!rating) {
      setError(t.review.ratingRequired);
      return;
    }
    setSubmitting(true);
    let sharePopup: Window | null = null;
    if (shareToFacebook) {
      sharePopup = window.open(
        "about:blank",
        `localhands-facebook-share-${bookingId}`,
        "popup=yes,width=640,height=640",
      );
      if (sharePopup) {
        sharePopup.opener = null;
        try {
          sharePopup.document.title = t.review.shareOpening;
          sharePopup.document.body.textContent = t.review.shareOpening;
        } catch {
          // The browser may close the blank popup before it can be populated.
        }
      }
    }
    try {
      const token = await getIdToken();
      const formData = new FormData();
      formData.set("rating", String(rating));
      if (comment.trim()) formData.set("comment", comment.trim());
      if (photo) formData.set("photos", photo);
      await apiRequest(`/api/bookings/${bookingId}/review`, {
        method: "POST",
        token,
        formData,
      });
      if (shareToFacebook) {
        const target = buildFacebookShareUrl(shareUrl);
        if (sharePopup) {
          try {
            sharePopup.location.assign(target);
          } catch {
            window.location.assign(target);
          }
        } else {
          window.location.assign(target);
        }
      }
      setSubmitted(true);
      onReviewed();
    } catch (caught) {
      sharePopup?.close();
      if (caught instanceof ApiClientError) {
        if (caught.code === "REVIEW_EXISTS") setError(t.review.exists);
        else if (caught.code === "REVIEW_NOT_ELIGIBLE")
          setError(t.review.notEligible);
        else if (
          caught.code === "PAYLOAD_TOO_LARGE" ||
          caught.code === "INVALID_IMAGE" ||
          caught.code === "IMAGE_TOO_LARGE" ||
          (caught.code === "INVALID_INPUT" && caught.field === "photos")
        )
          setError(t.review.photoError);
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
          <label className="label" htmlFor={`review-photo-${bookingId}`}>
            {t.review.resultPhotoLabel}
          </label>
          <div className="photo-picker">
            {photoPreview && (
              <Image
                src={photoPreview}
                alt={t.review.resultPhotoPreviewAlt}
                width={220}
                height={150}
                unoptimized
                className="photo-picker-preview"
              />
            )}
            <div className="photo-picker-controls">
              <label
                className="btn btn-secondary btn-small photo-button review-photo-button"
                htmlFor={`review-photo-${bookingId}`}
              >
                {photo
                  ? t.review.resultPhotoChange
                  : t.review.resultPhotoChoose}
                <input
                  ref={photoInput}
                  id={`review-photo-${bookingId}`}
                  className="visually-hidden"
                  type="file"
                  name="photos"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handlePhotoChange}
                  aria-describedby={`review-photo-help-${bookingId}`}
                />
              </label>
              {photo && (
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  onClick={removePhoto}
                >
                  {t.review.resultPhotoRemove}
                </button>
              )}
            </div>
          </div>
          <span className="help" id={`review-photo-help-${bookingId}`}>
            {t.review.resultPhotoHelp}
          </span>
        </div>
        <div className="review-share-field">
          <label className="checkbox-row" htmlFor={`review-share-${bookingId}`}>
            <input
              id={`review-share-${bookingId}`}
              name="shareToFacebook"
              type="checkbox"
              checked={shareToFacebook}
              onChange={(event) => setShareToFacebook(event.target.checked)}
              aria-describedby={`review-share-help-${bookingId}`}
              disabled={submitting}
            />
            <span>{t.review.shareToFacebook}</span>
          </label>
          <p className="help" id={`review-share-help-${bookingId}`}>
            {t.review.shareHint}
          </p>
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
