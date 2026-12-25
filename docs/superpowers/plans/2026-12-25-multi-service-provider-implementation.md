# LocalHands Multi-Service Provider Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let one LocalHands provider publish multiple independently priced/scheduled/rated services from one shared work base while keeping provider-wide booking capacity.

**Architecture:** Embed a server-identified `services[]` array in each `providers/{uid}` Firestore document and keep shared identity/work-base fields at provider level. Public search flattens providers into one candidate per service. Availability/booking evaluate the selected service's own window/radius but the existing provider/date/period `slotLocks` stays the single exclusivity lock. Profile saves use a transaction plus a provider `revision` and server-issued service IDs to prevent stale editors from overwriting edits or resurrecting removed IDs.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, Firebase Admin/Firestore/Storage, Vitest, Firebase Emulator Suite, Playwright, Cloud Functions v2.

**Spec:** [docs/superpowers/specs/2026-12-25-multi-service-provider-design.md](../specs/2026-12-25-multi-service-provider-design.md)

## Global Constraints

- One provider = one work starting point (`serviceLocation`, `locationPrecision`) and one provider-wide booking capacity.
- All service parameters other than provider identity and work starting point are independent: category/customCategory, title, description, priceCents, currency (always CAD), workPhoto, serviceRadiusKm, availability, rating, createdAt/updatedAt.
- 1–5 services per provider; at least one required (lowered from 10 so the maximum valid photo set fits the 28 MiB profile budget).
- Server generates every persisted service ID with `randomUUID()`. Client sends `clientKey` for photo matching and optional `id` only for an existing service. Any supplied `id` not in the current provider's services returns `409 PROFILE_CONFLICT`; never recreate a retired ID.
- Provider profile JSON includes `revision`; Existing revision must equal current revision, new profile sends `null`. Any mismatch returns `409 PROFILE_CONFLICT`; no partial writes/new orphan photos. `revision` increments by 1 per successful save.
- Profile multipart file parts are named `photo:<clientKey>`; photo per service ≤5 MB, JPEG/PNG/WebP with magic-byte check. Profile request body budget: 28 MiB.
- Booking input gains required `serviceId`. `slotLockId(providerId,date,period)` remains provider-wide and service-independent. `bookerLockId(bookerId,date,period)` remains.
- Rating is per service. `reviews/{bookingId}` carries `serviceId`; only that service's ratingSum/ratingCount/ratingAvg change.
- Currency is always CAD. `APP_TIMEZONE`, `APP_COUNTRY`, lead-minute rules, period definitions, and all existing status rules are unchanged.
- Apple sign-in remains hidden; Resend/Functions remain deferred.

## Review Focus

- Two different services of one provider booked for the same date/period: exactly one succeeds and both services' calendars show that period as booked afterwards.
- Service A's availability/radius/price/rating must never leak into service B's calendar/search/card/booking.
- Concurrent review and profile save: transaction retry preserves the just-written service rating; stale revision save returns `PROFILE_CONFLICT` and cleans newly uploaded photos.
- Per-service photo replace/remove: removed/replaced files are deleted only after commit, kept files and ratings are not lost.
- Editing/reloading a stale profile after a service was removed: removed ID cannot be recreated as a fresh service with old reviews.

---

## File map

- `src/lib/domain/search.ts`: public service/search result shapes and per-service search.
- `src/lib/domain/validation.ts`: multi-service provider schema, booking `serviceId`, shared constants.
- `src/lib/server/providers.ts`: ProviderRecord/ServiceRecord, public/own DTO mappers, detail with services.
- `src/lib/server/search-service.ts`: flatten all providers' services for search.
- `src/lib/server/availability-service.ts`: service-aware month/periods, provider-wide slot locks.
- `src/lib/server/bookings.ts`: selected service validation, snapshot, provider-wide lock.
- `src/lib/server/reviews.ts`: stamp serviceId and update that service's aggregate inside provider.services.
- `src/app/api/provider/profile/route.ts`: multi-photo multipart save, revision/ID checks, photo cleanup.
- `src/app/api/providers/[id]/availability/route.ts`: require `serviceId`.
- `src/components/provider-profile-form.tsx`: shared profile fields + repeatable service editor.
- `src/components/booking-calendar.tsx`, `src/app/providers/[id]/page.tsx`, `src/app/providers/[id]/book/*`, `src/components/booking-request-form.tsx`: selected-service flow and calendar.
- `src/components/search-result-card.tsx`, `src/app/search/page.tsx`: per-service result link/key.
- `src/messages/en.ts`, `src/messages/zh.ts`, `src/app/globals.css`: bilingual copy/classes for multi-service UI.
- `tests/unit/*`, `tests/integration/*`, `tests/e2e/*`: update fixtures/assertions and add multi-service regressions.
- `docs/...`, `README.md`: this feature's docs.

---

### Task 1: Domain contract, multi-service validation and search primitive

**Files:**
- Modify: `src/lib/domain/search.ts`, `src/lib/domain/validation.ts`
- Test: `tests/unit/validation.test.ts`, `tests/unit/geo-search.test.ts`

**Interfaces:**
- `PublicService` gains `providerId`, `serviceId`, `displayName`, and the existing public service fields/rating; `SearchCandidate = PublicService & { location: GeoPoint }`, `SearchResult = PublicService & { distanceKm: number }`.
- `searchProviders(candidates, origin, options)` still returns distance/rating sorted results but operates per service candidate; third tie-break uses `providerId`, then `serviceId`.
- `providerProfileSchema` accepts `{ revision: number|null, displayName, contactEmail, serviceAddress, services: ServiceInput[1..5] }`; `ServiceInput` contains `clientKey`, optional `id`, category/customCategory, serviceTitle, description, priceCents, serviceRadiusKm, availability.
- `bookingCreateSchema` adds `serviceId` (trimmed 1–128). Export `MAX_PROVIDER_SERVICES = 10`.

- [ ] Update `tests/unit/geo-search.test.ts` candidate builders to `providerId/serviceId` and add a case where two services of one provider each match separately and sort by own distance/rating; add a case where keyword matches only one service title.
- [ ] Extend `tests/unit/validation.test.ts`: valid profile with 2 services; rejects 0/11 services, duplicate clientKeys, duplicate supplied ids, invalid nested availability, missing customCategory for an `other` service, missing/invalid `serviceId` on booking.
- [ ] Run those two unit files and observe failures for the new shape/fields.
- [ ] Implement the types/schemas and per-service search haystack/return mapping in `search.ts`/`validation.ts`.
- [ ] Re-run the two unit files green; `git add` and commit domain changes.

### Task 2: Provider persistence, public projection and per-service search service

**Files:**
- Modify: `src/lib/server/providers.ts`, `src/lib/server/search-service.ts`, `src/app/api/provider/profile/route.ts`, `src/app/api/providers/[id]/route.ts` if shape typing needed
- Tests: `tests/integration/provider.test.ts`, `tests/integration/provider-rating-race.test.ts`, `tests/integration/test-data.ts`, `tests/unit/geo-search.test.ts` service fixtures

**Interfaces:**
- `ProviderRecord` has shared fields + `services: ServiceRecord[]` + `revision`; `ServiceRecord` has the fields in the spec.
- `toPublicService(record, service): PublicService`, `toSearchCandidates(record): SearchCandidate[]`, `toOwnProviderProfile(record): OwnProviderProfile`.
- `getProviderDetail(uid, origin?)` returns `{ provider: { uid, displayName, services: PublicService[], distanceKm? }, reviews: ReviewView[] }`; `ReviewView` includes `serviceId`.
- `getOwnProvider(uid)` returns shared provider fields, `services[]` with `workPhotoPath`, `workPhotoContentType`, `workPhotoUrl`, availability/radius, rating aggregates, `revision`, timestamps.
- `PUT /api/provider/profile` accepts the Task-1 JSON and `photo:<clientKey>` files. It validates all inputs/photos, geocodes once, uploads new images, transaction-merges by ID+revision, generates new UUID IDs for no-`id` services, preserves existing service ratings/createdAt, increments revision, deletes stale/replaced old photos after commit, cleans new uploads on any failure.

**Flow details:**
- Pre-read current provider to fail stale revision/missing-photo/unknown-id before geocoding/uploading where possible; always recheck inside transaction.
- Build photos map by `clientKey`; reject file entries for unknown clientKeys, duplicate keys, or multiple files per service. Every new service (no `id`) and every service without existing photo requires a file (`PHOTO_REQUIRED`).
- Keep body reader `readFormDataBounded`, budget `28 * 1024 * 1024`; file validation still `validateImageBytes`; new paths still `providerWorkPath`.
- `PROFILE_CONFLICT` is a normal 409 ApiError. Do not delete/replace old photos until transaction commits.

- [ ] Rewrite `tests/integration/test-data.ts` provider seed to new structure (shared fields + services with stable test IDs `"svc-main"` etc.); provide `seedProviderRecord(uid, overrides?)` accepting `services` and shared overrides. Update booking/search/action tests importing it to pass service IDs where needed.
- [ ] Redesign `provider.test.ts`/`provider-rating-race.test.ts` tests: create profile with two services/two photos; edit only one service; replace one photo and ensure old deleted/new served; removal cleans old photo; missing new photo rejects; invalid second service leaves no provider/photo; stale revision conflict leaves uploaded new photo cleaned; review committed during geocode preserved only on its service. Use unique `clientKey`, existing `id` for edits, `revision` initial null then response revision.
- [ ] Run new provider integration tests under emulator and observe failure (old single-service route).
- [ ] Implement `providers.ts` mappings and profile route multi-service transaction.
- [ ] Update `search-service.ts` to flatMap `toSearchCandidates`; ensure no stale single-service assumptions.
- [ ] Re-run provider tests green (plus targeted).
- [ ] Commit.

### Task 3: Availability, booking and reviews per service with provider-wide locks

**Files:**
- Modify: `src/lib/server/availability-service.ts`, `src/app/api/providers/[id]/availability/route.ts`, `src/lib/server/bookings.ts`, `src/lib/server/reviews.ts`, `src/lib/domain/validation.ts` if not complete
- Tests: `tests/integration/search-availability.test.ts`, `tests/integration/bookings.test.ts`, `tests/integration/booking-actions.test.ts`, `tests/integration/reviews.test.ts`, `tests/integration/test-data.ts`

**Interfaces:**
- `getProviderMonth(providerId, serviceId, month?, now?)`: service exists else `404 SERVICE_NOT_FOUND`; offered periods from that service's `availability`; `booked` if provider-wide slot lock exists. Route requires query `serviceId` → missing `400 INVALID_INPUT field serviceId`, includes it in response.
- `BookingRecord/BookingView` gain `serviceId`; `toBookingView` copies it. `BookingServiceSnapshot` stays service fields snapshot.
- `createBooking` finds service by `input.serviceId` inside transaction (`404 SERVICE_NOT_FOUND`), uses service availability/radius/window in validation and snapshot; provider slot lock key unchanged plus optional `serviceId` metadata; writes top-level `serviceId`.
- `createReview` writes `serviceId` from booking; transaction updates the matching `provider.services[i]` rating fields and writes services array+updatedAt; absent removed service leaves review stored without crashing.

**Tests:**
- [ ] Update unit/booking fixtures.
- [ ] Add integration regressions: two services different availability (morning-only vs afternoon-only) show only own offered periods on same date; a lock from service A marks `booked` on service B's otherwise available same period; service A radius 2 vs B radius 20 search/booking respects selected radius; second booking same provider/date/period for other service returns `SLOT_TAKEN` (including parallel two-service race); booking snapshot uses selected service title/price/category and window; wrong/missing serviceId returns expected 404/400; review for service A increments only A (`B` stays 0), counts/avg; second review on B independent; review after removing service still succeeds and stores serviceId.
- [ ] Run targeted integration tests and observe expected failures.
- [ ] Implement availability/route/booking/review changes.
- [ ] Re-run those suites green plus unit tests.
- [ ] Commit.

### Task 4: Provider editor UI for multiple services

**Files:**
- Modify: `src/components/provider-profile-form.tsx`, `src/messages/en.ts`, `src/messages/zh.ts`, `src/app/globals.css`, `src/app/provider/onboarding/page.tsx` only if types change

**Interfaces/behavior:**
- Shared fields state: displayName/contactEmail/serviceAddress; state `services: EditableService[]` where each has `clientKey`, `id?`, category/customCategory, title/description, price string, radius string, availability, currentPhotoUrl, photoFile, previewUrl, errors.
- Add service creates local card with `clientKey = crypto.randomUUID()` and default values, no persisted `id`. Remove disabled when `services.length === 1`.
- Shared base address and identity rendered once. Each service card contains its own category/custom, title, description, price, radius, weekday/weekend availability toggles/time windows, current/preview photo + hidden upload input. Use unique DOM ids like `service-${clientKey}-title`, `service-${clientKey}-photo`, etc.
- Save constructs JSON `{ revision: initial?.revision ?? null, displayName, contactEmail, serviceAddress, services: [...] }`; appends each changed/new file under `photo:${clientKey}`. Local validation includes per-service required photo, price, radius, time windows; show per-service field errors and top form error. Server `PROFILE_CONFLICT` shows reload/retry copy (add en/zh messages). Success replaces all state from returned profile (new server IDs/revision/photo URLs) and revokes object URLs.
- Reuse existing CSS classes; add service-card/remove/add/multi-service layout classes to globals; keep responsive/focus styles.

**Tests/checks:**
- [ ] Add/update E2E or component-level coverage (in existing Playwright flow) for adding two services and saving; first add explicit accessible labels/ids in form for tests.
- [ ] `npm run typecheck`/`lint` after updating dependent types; build.
- [ ] Commit.

### Task 5: Public search, provider detail, calendar and booking flow for a selected service

**Files:**
- Modify: `src/components/search-result-card.tsx`, `src/app/search/page.tsx`, `src/app/providers/[id]/page.tsx`, `src/components/booking-calendar.tsx`, `src/app/providers/[id]/book/page.tsx`, `src/app/providers/[id]/book/booking-page-client.tsx`, `src/components/booking-request-form.tsx`, `src/messages/en.ts`, `src/messages/zh.ts`, `src/app/globals.css`, `src/app/dashboard/*` / `src/components/booker-bookings.tsx` if view/service references need serviceId

**Behavior:**
- Search page keys `providerId:serviceId`; result link `/providers/{providerId}?service={serviceId}&origin=...`; card shows that service fields/rating.
- Provider page parses `service` query; picks matching service else first; uses shared provider name/distance. Render all service cards (selected visually/aria-current), each with its own photo/category/title/description/price/radius/rating and link to select (`?service=<id>&origin=...#availability`). Selected service hero/résumé plus shared `BookingCalendar providerId serviceId origin`. Reviews filtered by serviceId; empty text same; star aggregate per selected service.
- Calendar API fetch includes `serviceId`; bookHref includes `serviceId`; month changes keep it.
- Booking page query includes `serviceId`; fetch provider detail and pick service; invalid/missing service shows existing invalid-slot error panel. Pass selected `service` (public shape) to BookingRequestForm; summary uses that service title/price; POST body includes `providerId,serviceId,date,period,...`; failure map handles `SERVICE_NOT_FOUND` as slotUnavailable.
- Provider dashboard already renders booking.serviceSnapshot.title; ensure get list returns `serviceId` but no UI breakage. Booker dashboard view service link goes to `/providers/{providerId}?service={serviceId}`.
- Provider form success link to `/providers/{uid}` works and defaults first service.

**Tests:**
- [ ] Update/extend E2E selectors for two services, selected-service query, per-service title/price, calendar, booking form; maybe add provider detail route assertions.
- [ ] `typecheck/lint/build`; run existing unit/integration again for any type fallout.
- [ ] Commit.

### Task 6: End-to-end coverage, docs, production test-data reset and deployment

**Files:**
- Modify: `tests/e2e/helpers.ts`, `tests/e2e/localhands.spec.ts`, `README.md`, `docs/...` if needed

**E2E required coverage:**
- Provider signs in and publishes **two** services with same `serviceAddress` but distinct category/title/description/price/radius/availability/photo: e.g. `Home cleaning` (weekday 14:00–18:00, 15 km, 55.50) and `Garden help` (weekday 09:00–12:00, 8 km, 35.00) or different schedules such that same date period lock can be tested. 
- Search returns both matching services (empty q or keyword) and per-service price/title/rating. Provider page shows both, selecting one changes calendar. 
- Book service A future date/period; service B calendar same provider/date/period shows booked/unavailable due provider-wide lock. New booker direct booking attempt for B same slot gets SLOT_TAKEN (or calendar prevents; use API or UI direct).
- Confirm booking for A; both emails use A snapshot title. Review A; A rating 5 count1, B still 0 in search/detail. 
- Existing i18n (Apple hidden) tests stay green alongside dev sign-in assertions.
- Mobile 390px no horizontal overflow across two-service provider page/dashboard; screenshots updated if needed.
- Update helper seeding to new provider structure with services; `seedPastConfirmedBooking` includes serviceId and serviceSnapshot.

**Deployment/cleanup:**
- Delete test provider data from production project (user said test data need not preserve; currently one provider, no bookings/reviews) so new code starts clean. Do not delete unrelated user auth unless necessary.
- Run full local verification: web typecheck/lint/test/integration/build; functions tests unchanged; E2E. 
- Commit, push main; wait App Hosting rollout; verify live `https://localhands.app` homepage/search API/sign-in Google-only/no Apple, public provider page after manual data maybe. If production test data cannot be exercised without Google login, rely on local E2E and live smoke.
- Update ledger and mark goal complete only after verification.
