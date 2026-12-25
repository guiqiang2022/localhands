# WebP Upload Compression Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every new uploaded image is validated, auto-oriented, stripped of metadata, converted to WebP and guaranteed ≤1 MiB before it is written to Cloud Storage.

**Architecture:** Replace `sanitizePublicImage` with one server-only `compressImageForStorage(bytes, declaredType, field)` that first validates the original upload (≤5 MiB, JPEG/PNG/WebP magic/type), then iteratively encodes WebP at bounded dimensions/qualities until bytes ≤1,048,576. All three upload routes call this before `saveImage`; no direct raw upload path remains. Existing stored jpg/png/webp objects stay readable.

**Tech Stack:** sharp on Node server, Next route handlers, existing Firebase Storage helpers, Vitest unit + Emulator integration, Playwright E2E, i18n messages.

**Spec:** `docs/superpowers/specs/2026-12-26-webp-image-compression-design.md`

## Global Constraints

- Inputs: JPEG / PNG / WebP only, original upload ≤5 MiB; keep existing `validateImageBytes` declared-type + magic + size checks and `ApiError` fields.
- Stored outputs: `image/webp`, path extension `.webp`, bytes ≤1,048,576, exact content type/metadata consistent with actual bytes.
- Apply to every new upload path: provider service work photos, booking work-object photo, review result photo, review before-photo copy. No raw `saveImage` caller may remain for user uploads.
- Auto-rotate using EXIF orientation; preserve aspect ratio; do not enlarge; strip EXIF/GPS by default; alpha transparency remains supported via WebP.
- Compression happens before Storage write; failures map to `INVALID_IMAGE` or `IMAGE_TOO_LARGE` and existing cleanup must not leave objects.
- Existing production provider images (total 878,722 bytes, each <1 MiB) and other old jpg/png/webp objects are not migrated; readers continue using actual stored contentType.
- Keep existing multi-service, privacy gating, booking/review cleanup, auth, and error behavior unchanged.
- Use branch `feature/compress-images-webp`; merge only after fresh review passes.

## Review Focus

- A valid user file that is e.g. 4–5 MiB and noisy must yield a stored WebP ≤1 MiB, not just a smaller-but-still-over-limit file; verify both unit and at least one real route integration.
- Provider, booking, and review routes must all call compression before Storage write, with tests asserting `.webp` path/content type and byte size; a missed route could silently keep old sizes.
- Transparent PNG alpha must survive WebP conversion; EXIF/GPS/orientation must not survive; declared MIME mismatches and corrupt/oversized inputs must still fail with correct fields and no Storage/Firestore writes.
- Existing cleanup/replace/delete/rollback and gated photo read flows must remain correct when stored bytes/content type change to WebP; old png/jpg legacy files must still display/read.
- UI help copy must accurately say inputs up to5 MiB are accepted but stored as WebP ≤1 MiB; E2E image loading and mobile layout must remain intact.

---

### Task 1: Unified WebP compression primitive

**Files:**
- Modify: `web-app/src/lib/server/image-processing.ts`
- Modify: `web-app/tests/unit/image-processing.test.ts`
- Modify: `web-app/src/lib/server/storage.ts` only if a shared constant is needed (keep `MAX_IMAGE_BYTES=5 MiB` for input; add `MAX_STORED_IMAGE_BYTES=1 MiB` either here or image-processing)

**Interfaces:**
- `MAX_STORED_IMAGE_BYTES = 1024 * 1024`.
- `compressImageForStorage(bytes: Uint8Array, declaredType: string | undefined, field = "photos"): Promise<{ bytes: Buffer; contentType: "image/webp" }>`.
  - Internally calls `validateImageBytes(bytes, declaredType, field)` first (keeps original validation errors).
  - Uses sharp with `failOn:"error"`, `.rotate()`, `.resize({ width: maxDimension, height: maxDimension, fit:"inside", withoutEnlargement:true })`, `.webp({ quality, effort: 4 })`.
  - Try dimension 2048 with quality [82,70,58,46]; if all >1 MiB, reduce max dimension by 0.75 (floor) and repeat down to >=64; return first output `<= MAX_STORED_IMAGE_BYTES`. If no output fits, throw `ApiError("IMAGE_TOO_LARGE",400,field)` or `INVALID_IMAGE`; no raw bytes fallback.
  - Wrap sharp decode/encode errors as `ApiError("INVALID_IMAGE",400,field)`.
- Remove/replace old `sanitizePublicImage` export and update all callers to `compressImageForStorage` (Task 2 handles routes; unit tests updated now).

- [ ] **Step 1: Rewrite unit tests first** in `tests/unit/image-processing.test.ts`:
  - EXIF/orientation JPEG (with both exif data and orientation 6) → `compressImageForStorage(original, "image/jpeg", "photos")` returns contentType `image/webp`; sharp metadata after has format webp, no exif, orientation 1/undefined, expected rotated dimensions, output ≤1 MiB.
  - Transparent PNG → output webp, metadata format webp, raw decoded pixel/alpha remains (e.g. `ensureAlpha().raw()` has alpha channel or inspect `metadata.hasAlpha`), output ≤1 MiB.
  - Noisy large image: generate deterministic pseudo-random RGB at e.g. 1600×1200, encode input JPEG/PNG with sharp; assert input length ≤5 MiB and likely >1 MiB, then compression output length ≤1_048_576, metadata.format webp, longest side ≤2048. If generated input compresses under1 MiB at highest quality, choose dimensions/noise until output loop is exercised (e.g. 1800×1400 random RGB JPEG).
  - Undecodable bytes (<=5 MiB) and valid magic with corrupt body if practical → rejects `INVALID_IMAGE` with field; >5 MiB input → `IMAGE_TOO_LARGE`.
  - Update existing resize test to expect WebP max 2048.
- [ ] **Step 2: Run unit test and see missing `compressImageForStorage` RED.**
- [ ] **Step 3: Implement compression loop and constants.**
- [ ] **Step 4: Run targeted unit tests, watch pass; run typecheck/lint and commit Task 1 (routes will be temporarily broken until Task2 if old import removed—if needed keep a temporary alias only while inside same turn; commit only after routes updated or commit alias then remove; prefer combine route caller import change minimally).**

---

### Task 2: Route all uploads through compression and update integration tests

**Files:**
- Modify: `web-app/src/app/api/provider/profile/route.ts`
- Modify: `web-app/src/app/api/bookings/route.ts`
- Modify: `web-app/src/app/api/bookings/[id]/review/route.ts`
- Modify: `web-app/src/lib/server/bookings.ts` only if needed for types/comment (PreparedBookingPhoto already generic bytes+ImageMimeType)
- Modify tests: `tests/integration/provider.test.ts`, `booking-photos.test.ts`, `reviews.test.ts`, `review-before-after-photos.test.ts`, `provider-rating-race.test.ts`, `anonymous-auth.test.ts` as needed
- Add: one route-level noisy/large upload test verifying stored Storage object bytes ≤1 MiB and actual metadata format webp.

**Interfaces:**
- Provider route: `const prepared = await compressImageForStorage(bytes, photo.type, \`services.${index}.photo\`);` then path `providerWorkPath(actor.uid, prepared.contentType)` and `saveImage(path, prepared.bytes, prepared.contentType)`. Uploaded photo records content type webp. Failure before save behaves as before.
- Booking route: `const compressed = await compressImageForStorage(bytes, file.type, "photo")`; `photo = { bytes: compressed.bytes, contentType: compressed.contentType }`; `createBooking` saves webp private file and records photoContentType webp.
- Review route: result files use `compressImageForStorage(bytes, file.type, "photos")`; before copy uses `compressImageForStorage(original.bytes, original.contentType, "photos")`; both paths `.webp`, stored contentType webp. Cleanup/gating unchanged.

- [ ] **Step 1: Update/add failing integration assertions first**:
  - `provider.test.ts`: newly uploaded paths end `.webp`; `workPhotoContentType`/response workPhotoContentType `image/webp`; Storage read contentType `image/webp`; public image fetch content-type `image/webp`. Replace PNG magic expectations for newly stored photos with WebP metadata/magic check via sharp or `RIFF...WEBP`. Replacement/delete/conflict cleanup cases still target `.webp`.
  - `booking-photos.test.ts`: successful booking photo path `.webp`, `photoContentType "image/webp"`, readImage contentType webp, private GET content-type webp; no-photo and error cases unchanged. Add a noisy large PNG/JPEG upload (≤5 MiB) through multipart route; assert stored object size `<=1048576` and sharp metadata format `webp`, width/height preserved ratio/no bigger than2048.
  - `reviews.test.ts`: new result path `.webp`; detail photoUrls same gated; getReviewPhoto content-type webp and WebP header. Legacy seeded png paths still serve `image/png` and remain visible. Parallel duplicate cleanup file count continues. 
  - `review-before-after-photos.test.ts`: `beforePhotoPath` and result `photoPaths[0]` end `.webp`; `readImage` contentType webp; sharp metadata format webp/no exif; gated responses image/webp. JPEG EXIF fixtures accepted as input then stored webp. Before original private stored seed can remain jpg for legacy source test, but route's generated before copy is webp; adjust expectation accordingly. 
  - `provider-rating-race.test.ts`/`anonymous-auth.test.ts`: update any `.png` path/content-type expectations but preserve cleanup/guard behavior.
- [ ] **Step 2: Change all three routes to call `compressImageForStorage`; remove old `sanitizePublicImage`/raw validate+save paths. Ensure no `saveImage` caller uses raw user upload bytes.**
- [ ] **Step 3: Run targeted integration suites, then full integration, typecheck/lint/unit; commit Task 2.**

---

### Task 3: UI copy, E2E updates, docs, verification and deploy

**Files:**
- Modify: `web-app/src/messages/en.ts`, `web-app/src/messages/zh.ts` (photo help copy in providerForm, booking, review)
- Modify: `web-app/tests/e2e/localhands.spec.ts`, `tests/e2e/auth.spec.ts` if type expectations
- Modify: `web-app/README.md`
- Possibly update screenshots only if visible copy/UI appears changed (upload controls help text may change; refresh affected ones)

**Interfaces/Copy:**
- providerForm.photoHelp: input one JPEG/PNG/WebP up to5 MB; stored after automatic compression to WebP ≤1 MB.
- booking.photoHelp: same optional work-object photo input limit, compressed/stored to WebP ≤1 MB.
- review.resultPhotoHelp: same optional result photo input limit, compressed/stored to WebP ≤1 MB; comparison copy unchanged.
- README image/storage bullets: all new uploads server-side WebP compression ≤1 MiB, input5 MiB, EXIF/GPS stripped, existing files not rewritten.
- E2E main flow expectations: `bookingData.photoPath` ends `.webp`, `photoContentType === "image/webp"`; `workPhotoPath` regex `.webp`; past seeded before path uses stored webp; review before path `.webp`; browser image naturalWidth checks remain >0; provider dashboard/photo/review comparison unaffected. Input uploads remain PNG fixture.
- Existing E2E tests must pass unchanged otherwise.

- [ ] **Step 1: Update i18n help copy** both languages; ensure i18n shape tests pass.
- [ ] **Step 2: Update E2E path/type assertions to webp** and run E2E; fix any rendering/browser support issues. Capture refreshed screenshots if needed (images still render).
- [ ] **Step 3: Update README** storage/upload sections. Mention only new uploads converted; old jpg/png/webp continue.
- [ ] **Step 4: Final verification:** web typecheck, lint, unit, build; full integration emulators; full E2E; functions tests unchanged. Fresh-context reviewer on `main..feature/compress-images-webp`; fix Critical/Important with RED→GREEN tests.
- [ ] **Step 5: Commit, push branch and main fast-forward, wait App Hosting rollout SUCCEEDED, live smoke home/search/sign-in and maybe probe normal pages; read-only production storage check confirms existing objects untouched. Update ledger/goal.**
