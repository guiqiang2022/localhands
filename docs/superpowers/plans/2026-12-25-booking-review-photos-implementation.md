# Booking & Review Photo Comparison Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove the provider contact-email helper text; let a booker attach one optional private work-object photo to a booking and one optional result photo to the review, with a sanitized public Before/After comparison.

**Architecture:** Keep the original booking photo private in Storage and expose it only through a booking-participant photo route. New review photos are sanitized with sharp, stored under review paths, and served only through a route that verifies the review document exists; a review can reference a sanitized copy of its booking's before photo only when it also has a result photo. Booking creation remains transactional and cleans up uploaded photos on failure.

**Tech Stack:** Next.js 16 route handlers, React 19, TypeScript, Zod, Firebase Admin Auth/Firestore/Storage, Vitest, Playwright, sharp, Cloud Functions mail templates.

**Spec:** `docs/superpowers/specs/2026-12-25-booking-review-photos-design.md`

## Global Constraints

- One optional booking photo and one optional review result photo; new review submissions allow at most one photo in `photoPaths`. Existing reviews with 2–3 photos must remain readable and visible.
- JPEG / PNG / WebP only, each original upload ≤5 MiB, magic-byte/type validation remains server-side. Booking multipart body limit is 6 MiB; no image upload can bypass existing booking locks/eligibility.
- New review photos (result and published before copy) must be re-encoded with sharp, auto-rotated, metadata (including EXIF/GPS) removed, and served only after a committed review exists.
- Original booking photos stay private at `bookings/{bookingId}/{uuid}.{ext}`. Only the booker and provider can read them before publication; public review views must never expose the original booking path.
- `/api/images/...` serves only provider work photos. Review photos go through `/api/reviews/[id]/photo`.
- Keep all existing multi-service, rating-isolation, booking-lock, timezone, localization, privacy, and bounded-multipart behavior.
- Contact email field keeps its label/input/error handling; only the helper sentence under it is removed in both languages.
- Commit on `feature/booking-review-photos`. Do not merge/deploy until final review passes.

## Review Focus

- Photo endpoints must not leak a booking photo to a nonparticipant or a review photo before the review exists; tests for unauthenticated, other-user, missing review, and failed review submission.
- Slot/booker-lock failure after a booking-photo upload must leave no booking document and no stored orphan; invalid/oversized image must fail before creating a booking.
- Review publication with both photos must expose only sanitized copies; EXIF/GPS must not survive in either public image, and invalid result-image data must not create a review or partial public files.
- Partial-photo cases (booking has no photo, review has no result, review has result but booking has none, legacy review with multiple photos) must render/return without broken comparison slots.
- Provider form and booking/review forms must remain usable on mobile, with accessible labels, previews, removable selection, and unchanged no-photo flows.

---

### Task 1: Secure public review image pipeline

**Files:**
- Modify: `web-app/package.json`, `web-app/package-lock.json` (add direct dependency `sharp@^0.35.6`)
- Create: `web-app/src/lib/server/image-processing.ts`
- Create: `web-app/src/app/api/reviews/[id]/photo/route.ts`
- Create: `web-app/tests/unit/image-processing.test.ts`
- Modify: `web-app/src/lib/server/storage.ts` (export `reviewPhotoPath` stays; later tasks add booking path)
- Modify: `web-app/src/app/api/images/[...path]/route.ts` (allow only provider work paths)
- Modify: `web-app/src/lib/server/providers.ts` (`ReviewView`, `toReviewView`, `getProviderDetail` review IDs/URLs)
- Modify: `web-app/tests/integration/reviews.test.ts` (existing photo assertions and routes)

**Interfaces:**
- `sanitizePublicImage(bytes: Uint8Array, contentType: ImageMimeType, field?: string): Promise<{ bytes: Buffer; contentType: ImageMimeType }>` in `image-processing.ts`. Re-encodes with sharp, auto-rotates, resizes to fit 2048×2048, strips metadata, preserves JPEG/PNG/WebP content type, throws `ApiError("INVALID_IMAGE" | "IMAGE_TOO_LARGE", 400, field)` when input is undecodable/too large.
- `GET /api/reviews/[id]/photo?kind=before|result&index=0`: 400 `INVALID_INPUT` field `kind` or `index` for malformed query; 404 `NOT_FOUND` for missing review/photo; otherwise returns bytes with actual image content type and public immutable cache.
- `ReviewView` adds optional `beforePhotoUrl?: string`; `photoUrls` are `/api/reviews/{encoded-id}/photo?kind=result&index={i}`. `toReviewView(id: string, data: Record<string, unknown>): ReviewView`. `beforePhotoUrl` is present only if `data.beforePhotoPath` is a nonempty string.
- Existing `/api/images/[...path]` rejects all `reviews/...` paths with 404.

- [ ] **Step 1: Write failing unit tests** in `tests/unit/image-processing.test.ts`:
  - Generate an EXIF-tagged JPEG with sharp (`withMetadata({ exif: { IFD0: { ImageDescription: "secret-location" } }, orientation: 6 })`), assert sharp metadata sees exif before, call `sanitizePublicImage`, assert output metadata has no `exif` and orientation is normalized/absent, content type stays `image/jpeg`.
  - Generate a transparent PNG, assert sanitized output remains PNG and bytes are decodable. Use a small image and optionally an oversized-width image to assert max dimension ≤2048.
  - Call sanitizer with random non-image bytes and assert `INVALID_IMAGE`; with >5 MiB valid-looking input/decoded oversized output if needed assert `IMAGE_TOO_LARGE`.
- [ ] **Step 2: Run the unit test; expect failure because `image-processing.ts` does not exist.** `npm --prefix web-app test -- tests/unit/image-processing.test.ts`.
- [ ] **Step 3: Add sharp dependency and implement `sanitizePublicImage`.** Install direct dependency (`npm --prefix web-app install sharp@^0.35.6 --save`), create the module with `sharp(Buffer.from(bytes), { failOn: "error" })`, `.rotate()`, `.resize({ width: 2048, height: 2048, fit: "inside", withoutEnlargement: true })`, explicit JPEG/PNG/WebP output, and `MAX_IMAGE_BYTES` output-size guard.
- [ ] **Step 4: Add the gated review photo route and restrict `/api/images`.** Route validates `kind` (`before` or `result`, default `result`) and nonnegative integer `index` (default 0; only meaningful for result), checks the review document exists, resolves `beforePhotoPath` or `photoPaths[index]`, returns 404 for missing/nonstring path or missing object. Replace the review branch in `ALLOWED_IMAGE_PATH` with provider-work-only regex. Update `ReviewView`, `toReviewView(id, data)`, and `getProviderDetail` to emit gated URLs and optional `beforePhotoUrl`.
- [ ] **Step 5: Update existing review tests** for one-photo rule and gated serving:
  - Comment/photos test submits one result photo; assert stored path, `getReviewPhoto` 200 content-type PNG, and `getImage` on the same `reviews/...` path returns 404.
  - Count test submits two photos and expects 400 `INVALID_INPUT` field `photos`.
  - Legacy compatibility test seeds a review document with three `photoPaths` and asserts `getProviderDetail` exposes three result URLs and each route returns bytes (or at least URL mapping and first route 200).
- [ ] **Step 6: Run unit + targeted integration** (`image-processing.test.ts`, `reviews.test.ts`) and fix until green. Commit source/tests/package files for Task 1.

---

### Task 2: Private booking photo lifecycle

**Files:**
- Modify: `web-app/src/lib/domain/validation.ts` (add `MAX_BOOKING_BODY_BYTES = 6 * 1024 * 1024`)
- Modify: `web-app/src/lib/server/storage.ts` (add `bookingPhotoPath`)
- Modify: `web-app/src/lib/server/bookings.ts` (`BookingRecord.photoPath/photoContentType`, `BookingView.hasPhoto`, `createBooking` optional prepared photo, cleanup on failure)
- Modify: `web-app/src/app/api/bookings/route.ts` (JSON or multipart with `photo`)
- Create: `web-app/src/app/api/bookings/[id]/photo/route.ts` (authenticated participant reader)
- Create: `web-app/tests/integration/booking-photos.test.ts`

**Interfaces:**
- `bookingPhotoPath(bookingId: string, contentType: ImageMimeType): string` → `bookings/{bookingId}/{uuid}.{jpg|png|webp}`.
- `createBooking(bookerId: string, input: BookingCreateInput, photo?: { bytes: Uint8Array; contentType: ImageMimeType }): Promise<{ bookingId: string }>`.
- `BookingRecord.photoPath?: string; photoContentType?: ImageMimeType; BookingView.hasPhoto: boolean`; `toBookingView` sets `hasPhoto: Boolean(data.photoPath)`.
- `GET /api/bookings/[id]/photo`: requires auth; returns 404 `NOT_FOUND` for invalid booking/photo, nonparticipant, or missing storage object; otherwise 200 image bytes with `cache-control: private, no-store`.
- `POST /api/bookings`: if `content-type` is not multipart, keep JSON behavior. Multipart uses bounded reader with `MAX_BOOKING_BODY_BYTES` and field error `photo`; copy only string-valued form fields into `validateBookingInput`; accept 0 or1 `photo` File, reject extra/non-file `photo` with 400 `INVALID_INPUT` field `photo`; validate bytes before calling `createBooking`.

- [ ] **Step 1: Write failing integration tests** in `tests/integration/booking-photos.test.ts` using emulator helpers/tiny PNG and a deliberately corrupt File:
  - Multipart POST with valid `photo` creates booking 201, record has `photoPath` under `bookings/{bookingId}/` and contentType; storage object exists; GET photo as booker returns 200 bytes; as provider returns 200; as other signed-in user and anonymous returns 404; no-photo booking has `hasPhoto:false` and photo endpoint 404.
  - Corrupt file returns 400 `INVALID_IMAGE` field `photo` and no booking/orphan files; 6 MiB+ body or >5 MiB fake image returns 413/400 with field photo and no writes.
  - Slot conflict with a valid booking photo returns 409 `SLOT_TAKEN` and leaves zero newly stored booking files; same for booker-busy if feasible.
  - Existing JSON booking request still returns 201 and no photo fields.
- [ ] **Step 2: Run targeted tests; expect failures for missing routes/types.**
- [ ] **Step 3: Implement storage/bookings primitives.** Extend booking record/view, generate path from `bookingRef.id`, upload after geocode and before transaction, include photo fields in booking doc, and delete the uploaded object if the transaction throws. Export a cleanup helper if needed; do not swallow cleanup errors silently without logging.
- [ ] **Step 4: Implement multipart route parsing and private GET route.** For multipart parse with `readFormDataBounded(request, MAX_BOOKING_BODY_BYTES, "photo")`; validate file with `validateImageBytes(bytes, file.type, "photo")`. Return normal JSON create result. GET route verifies Firebase user and booking participant before reading Storage.
- [ ] **Step 5: Run targeted tests and existing `bookings.test.ts` / `booking-actions.test.ts`; fix regressions and commit Task 2.**

---

### Task 3: Review result photo and sanitized before/after linkage

**Files:**
- Modify: `web-app/src/lib/domain/validation.ts` (`reviewCreateSchema`: photoPaths max 1; optional `beforePhotoPath`)
- Modify: `web-app/src/lib/server/reviews.ts` (return booking from `assertReviewEligible`; write `beforePhotoPath` only when result photo exists and booking has a photo)
- Modify: `web-app/src/app/api/bookings/[id]/review/route.ts` (sanitize result photo, generate sanitized before copy from booking photo, cleanup all written paths on error)
- Modify: `web-app/src/lib/server/providers.ts` (`toReviewView` already from Task1; ensure beforePhotoUrl maps only to public before path)
- Add/extend: `web-app/tests/integration/reviews.test.ts`, `web-app/tests/integration/booking-review-photos.test.ts`
- Modify any existing integration helpers that send >1 review photo

**Interfaces:**
- `assertReviewEligible(...): Promise<BookingRecord>` returns the eligible booking after checks.
- `ReviewCreateInput = { rating; comment; photoPaths: string[]; beforePhotoPath?: string }` with runtime max 1 `photoPaths`.
- Review route writes sanitized result photo(s) to `reviewPhotoPath` and, only when result exists and `booking.photoPath` exists, reads that original private image, sanitizes it, saves a separate `reviews/{bookingId}/{uuid}.{ext}` before copy, passes its path as `beforePhotoPath`. `uploadedPaths` cleanup covers result + before copies. `createReview` stores `beforePhotoPath` only when `input.photoPaths.length > 0`.
- `ReviewView.beforePhotoUrl` is `/api/reviews/{id}/photo?kind=before` only when stored `beforePhotoPath` exists; raw booking path never appears in public details.

- [ ] **Step 1: Add failing integration tests** for:
  - Review with one result photo on a booking whose record has a private `photoPath` (seed or create via Task2): response 201; review doc `photoPaths` length1 and `beforePhotoPath` length1; provider detail returns both `beforePhotoUrl` and one result URL; both routes return 200 after review; raw booking path is absent from public JSON and `/api/images/bookings/...` rejects.
  - Gating: before review exists, `/api/reviews/{bookingId}/photo?kind=before` and `?kind=result` return 404 even if Storage objects were staged; after committing review doc, they return bytes. Test a failed/duplicate review leaves no readable candidate paths.
  - Missing sides: booking without photo + result photo → no beforePhotoUrl, result works; booking with photo + rating-only review → no beforePhotoUrl, no public before copy; review result photo on no-photo booking still sanitized and served.
  - Sanitizer path: uploads with EXIF metadata are re-encoded (public response has no EXIF metadata) and stored paths have sanitized content-type/extension.
  - Cleanup: duplicate/parallel review with photo leaves exactly one stored review object set referenced by winning review; no unreferenced preview/before temp files.
- [ ] **Step 2: Run tests; expect failures for missing before handling/max.**
- [ ] **Step 3: Implement validation + review route + createReview linkage.** Keep eligibility/service rating behavior unchanged; do not create `beforePhotoPath` without both images. Ensure route cleanup on every failure after upload.
- [ ] **Step 4: Update existing review tests** assertions for `photoUrls` gated paths, max-one count, and cleanup; run targeted + full reviews tests and commit Task 3.**

---

### Task 4: Provider/booking/review UI and public comparison

**Files:**
- Modify: `web-app/src/components/provider-profile-form.tsx` (remove `aria-describedby`/helper span for contact email)
- Modify: `web-app/src/messages/en.ts`, `web-app/src/messages/zh.ts`
- Create: `web-app/src/components/booking-photo.tsx`
- Modify: `web-app/src/components/booking-request-form.tsx`
- Modify: `web-app/src/components/provider-bookings.tsx`, `web-app/src/components/booker-bookings.tsx`
- Modify: `web-app/src/components/review-form.tsx`
- Modify: `web-app/src/app/providers/[id]/page.tsx`
- Modify: `web-app/src/app/globals.css`

**Interfaces:**
- `BookingPhoto({ bookingId: string; alt: string })`: client component; gets token from `useAuth().getIdToken()`, fetches `/api/bookings/{id}/photo`, creates/revokes object URL, renders `next/image` unoptimized `booking-photo` image only after success.
- Booking form adds an optional single file input `#booking-photo` with preview, replace/remove control, client type/size validation; always JSON when no photo, FormData with all booking fields plus `photo` when selected. `failureFor` maps `INVALID_IMAGE | IMAGE_TOO_LARGE | PAYLOAD_TOO_LARGE` to booking photo error and field `photo`.
- Dashboard cards render `BookingPhoto` (label/alt from `dashboard.bookingPhotoLabel`) when `booking.hasPhoto`.
- Review form uses single optional file (`name="photos"`), preview/remove/replace, no `multiple`, validates ≤5 MB/allowed MIME; maps invalid/too-large/too-many error to `review.photoError`.
- Provider detail review card: when `review.beforePhotoUrl && review.photoUrls.length>0` render `.review-comparison` with two figures: before URL + `providerDetail.beforePhotoLabel`/alt, first result URL + `providerDetail.afterPhotoLabel`/alt; if legacy review has extra `photoUrls.slice(1)`, render them below in `.review-photos`. Without beforePhotoUrl render all result photos in `.review-photos` as today. No empty compare columns.

- [ ] **Step 1: Remove contact-email helper UI and message key** from both locales; ensure no `contactEmailHelp`/grep references remain and the name/email grid aligns without extra helper height.
- [ ] **Step 2: Add all new translations** (English and Chinese shape-identical): booking photo label/help/choose/change/remove/preview alt/error; dashboard booking-photo label; review result-photo label/help/choose/change/remove/preview alt/error/intro update; provider detail before/after labels and alts; remove old review photosLabel/photosHelp/photoCount/tooManyPhotos if no longer used. Keep existing keys used by tests unless replaced consistently.
- [ ] **Step 3: Implement `BookingPhoto` + dashboard thumbnails + booking form photo picker**; verify TS/lint and render private images only when hasPhoto. Add CSS for picker preview, dashboard thumbnail, comparison grid, labels, mobile stacking.
- [ ] **Step 4: Replace review multi-photo input with single result-photo picker** and implement provider page before/after layout + legacy extras.
- [ ] **Step 5: Run typecheck/lint/unit/build and existing integration tests; commit Task 4.**

---

### Task 5: Mail notice, E2E coverage, docs, final verification/deploy

**Files:**
- Modify: `functions/src/index.ts`, `functions/src/mail/templates.ts`, `functions/test/templates.test.ts`
- Modify: `web-app/tests/e2e/helpers.ts`, `web-app/tests/e2e/localhands.spec.ts`
- Modify: `web-app/README.md`, refresh `web-app/docs/screenshots/*`
- Optionally add/update helper script outside repo for production smoke (not committed).

**Interfaces:**
- `MailBooking.hasPhoto?: boolean`; `asMailBooking` sets `hasPhoto: typeof data.photoPath === "string"`. `buildBookingCreatedEmail` includes localized row/text only when true; confirmed mail unchanged.
- E2E helper `seedPastConfirmedBooking` accepts optional `photoPath?: string; photoContentType?: string` and writes them for before/after review coverage.

- [ ] **Step 1: Add failing functions template tests** for English/Chinese booking-created mail with `hasPhoto:true` containing the localized photo notice, and with absent/false not containing it; test `asMailBooking` not directly exported → verify via template input and/or export a small helper only if needed.
- [ ] **Step 2: Implement template notice and asMailBooking `hasPhoto`; run `npm --prefix functions test`; commit functions changes with task.**
- [ ] **Step 3: Update E2E main journey:**
  - Assert provider contact email helper text is gone and account fields remain visible.
  - During the cleaning booking, attach the fixture work-sample image to `#booking-photo`; assert preview and selected state; after submit read booking doc `photoPath` exists and `photoContentType` is png.
  - Provider dashboard card shows `.booking-photo`; new booking email text contains the photo notice (outbox).
  - For `seedPastConfirmedBooking`, pass the created booking's `photoPath`/content type so the seeded completed booking has a private before photo.
  - On review submission attach one result image (fixture); assert review doc has `photoPaths` length1 and `beforePhotoPath` length1; public provider page shows `.review-comparison` with two images/captions Before/After and no extra result photos; garden service still no before/after.
  - Check `/api/images/bookings/...` returned 404 and gated review photo endpoints work in live test page context if practical; at least DOM image `naturalWidth>0`.
  - Mobile checks include new booking photo preview/review comparison maybe at least no horizontal overflow on provider page with comparison.
  - Update screenshot names existing docs and add compare screenshot if desired.
- [ ] **Step 4: Run full verification:**
  - `npm --prefix web-app run typecheck`, `lint`, `test`, `build`.
  - Emulator integration (auth/firestore/storage) full suite.
  - Emulator E2E (auth/firestore/storage/functions) full suite; functions unit tests.
  - Fresh-context whole-branch reviewer on `main..feature/booking-review-photos`; address findings and rerun affected checks.
- [ ] **Step 5: Update README** with photo flow, privacy (private before photo until review, participant-only photo endpoint, sanitized public copies), API rows, file limits; update screenshots after passing E2E.
- [ ] **Step 6: Commit Task 5, push branch, merge fast-forward to main only after review says ready, wait App Hosting rollout `SUCCEEDED`, live smoke `https://localhands.app` (home/search/sign-in + new gated/missing behavior), update ledger/goal complete.**
