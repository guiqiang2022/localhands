import { periodBounds } from "@/lib/domain/availability";
import type { ReviewCreateInput } from "@/lib/domain/validation";
import { bookingClockConfig } from "./availability-service";
import type { BookingRecord } from "./bookings";
import { getAdminDb } from "./firebase-admin";
import { ApiError } from "./http";
import type { ProviderRecord } from "./providers";

function requireReviewEligible(
  bookerId: string,
  booking: BookingRecord,
  now: Date,
  timeZone: string,
): void {
  if (booking.bookerId !== bookerId) {
    throw new ApiError("FORBIDDEN", 403);
  }
  if (booking.status !== "confirmed") {
    throw new ApiError("REVIEW_NOT_ELIGIBLE", 409);
  }
  const { end } = periodBounds(booking.date, booking.period, timeZone);
  if (now.getTime() < end.getTime()) {
    throw new ApiError("REVIEW_NOT_ELIGIBLE", 409);
  }
}

export async function assertReviewEligible(
  bookerId: string,
  bookingId: string,
  now: Date = new Date(),
): Promise<BookingRecord> {
  const db = getAdminDb();
  const { timeZone } = bookingClockConfig();
  const snapshot = await db.collection("bookings").doc(bookingId).get();
  if (!snapshot.exists) throw new ApiError("NOT_FOUND", 404);
  const booking = snapshot.data() as BookingRecord;
  requireReviewEligible(bookerId, booking, now, timeZone);
  const review = await db.collection("reviews").doc(bookingId).get();
  if (review.exists) throw new ApiError("REVIEW_EXISTS", 409);
  return booking;
}

export async function createReview(
  bookerId: string,
  bookingId: string,
  input: ReviewCreateInput,
  now: Date = new Date(),
): Promise<void> {
  const db = getAdminDb();
  const { timeZone } = bookingClockConfig();
  const bookingRef = db.collection("bookings").doc(bookingId);
  const reviewRef = db.collection("reviews").doc(bookingId);
  const userRef = db.collection("users").doc(bookerId);

  await db.runTransaction(async (transaction) => {
    const [bookingSnapshot, reviewSnapshot, userSnapshot] = await Promise.all([
      transaction.get(bookingRef),
      transaction.get(reviewRef),
      transaction.get(userRef),
    ]);
    if (!bookingSnapshot.exists) throw new ApiError("NOT_FOUND", 404);
    const booking = bookingSnapshot.data() as BookingRecord;
    requireReviewEligible(bookerId, booking, now, timeZone);
    if (reviewSnapshot.exists) throw new ApiError("REVIEW_EXISTS", 409);

    const providerRef = db.collection("providers").doc(booking.providerId);
    const providerSnapshot = await transaction.get(providerRef);
    if (!providerSnapshot.exists) {
      throw new ApiError("PROVIDER_NOT_FOUND", 404);
    }
    const provider = providerSnapshot.data() as ProviderRecord;
    const serviceIndex = provider.services.findIndex(
      (service) => service.id === booking.serviceId,
    );
    const reviewedService =
      serviceIndex >= 0 ? provider.services[serviceIndex] : null;
    const ratingSum = (reviewedService?.ratingSum ?? 0) + input.rating;
    const ratingCount = (reviewedService?.ratingCount ?? 0) + 1;
    const ratingAvg = ratingSum / ratingCount;
    const userData = userSnapshot.data() as
      | { displayName?: string }
      | undefined;
    const reviewerName =
      userData?.displayName?.trim() || "Neighbour";
    const beforePhotoPath =
      input.photoPaths.length > 0 && booking.photoPath
        ? input.beforePhotoPath
        : undefined;

    transaction.set(reviewRef, {
      bookingId,
      providerId: booking.providerId,
      serviceId: booking.serviceId,
      bookerId,
      rating: input.rating,
      comment: input.comment,
      photoPaths: input.photoPaths,
      ...(beforePhotoPath ? { beforePhotoPath } : {}),
      reviewerName,
      createdAt: now,
    });
    if (reviewedService) {
      const nextServices = provider.services.map((service, index) =>
        index === serviceIndex
          ? {
              ...service,
              ratingSum,
              ratingCount,
              ratingAvg,
              updatedAt: now,
            }
          : service,
      );
      transaction.update(providerRef, {
        services: nextServices,
        updatedAt: now,
      });
    }
  });
}
