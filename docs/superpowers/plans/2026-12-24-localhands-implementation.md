# LocalHands Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the approved LocalHands bilingual neighbourhood-service marketplace on Next.js 16 and Firebase, then prove the complete booking → confirmation → review flow with unit, emulator integration, and real-browser tests.

**Architecture:** Next.js App Router UI authenticates with Firebase Auth and calls thin `/api/*` Route Handlers with a Bearer ID token. The handlers use Firebase Admin SDK to read/write Firestore; all booking uniqueness is enforced in one Firestore transaction with deterministic provider and booker lock documents. Images go through authenticated server upload endpoints and a public whitelist image proxy. Firestore-triggered Cloud Functions send the two required emails through Resend or a testable outbox. Firestore and Storage client access is denied.

**Tech Stack:** Next.js 16.5.3 (App Router, Route Handlers), React 19.3.1, strict TypeScript, Tailwind CSS 4.3.3, Firebase Web SDK + Admin SDK + Auth/Firestore/Storage/Functions Emulators, Zod, Luxon, Vitest, Playwright, Cloud Functions for Firebase v2, Resend HTTP API.

**Spec:** [2026-12-24-localhands-design.md](../specs/2026-12-24-localhands-design.md)

## Global Constraints

- Default market config: `APP_TIMEZONE=America/Toronto`, `APP_COUNTRY=CA`, currency `CAD`, `BOOKING_LEAD_MINUTES=60`; all are configurable but the default values are what tests pin.
- Periods are fixed: morning `[08:00, 12:00)`, afternoon `[13:00, 18:00)`. Arrival times are 30-minute grid points. A period is offered only if at least one arrival grid point lies in `providerWindow ∩ periodWindow` and, for today, starts at least 60 minutes after now.
- 60-minute same-day lead; provider confirm/decline allowed only before period end; booker cancel allowed only before period start; review only for a `confirmed` booking after its booked period ended; one review per booking.
- One offering per provider. `other` requires a public/searchable `customCategory` (2–40 chars). Rating is required integer 1–5; comment and up to 3 photos are optional.
- No money movement anywhere. Keep the offline-payment notice in the confirmation UI and both emails.
- Firestore and Storage rules deny all direct client access. Business data is read/written only via `/api/*` with Firebase Admin SDK; responses use explicit public projections and never expose `contactEmail`, `serviceLocation`, `contact`, or phone on public routes.
- All static UI copy, error codes, aria-labels, dates, and both email templates work in `zh` and `en`. User content is never machine-translated.
- For every HTML/CSS/client-side JS slice, invoke the `modern-web-guidance` skill first and run its `search`/`retrieve` guidance before writing UI. Use `frontend-design`, `test-driven-development`, `systematic-debugging`, `verification-before-completion`, and the relevant Firebase skills when their trigger applies.
- Do not commit unrelated existing files. `web-app` is the only git repository; `functions/` and root Firebase config files are outside git, so they are edited and verified but cannot be committed here. Never deploy to production or use/require real OAuth/mail/geocoding credentials in this plan.
- Stop after each task for its own test cycle; run `npm run typecheck` and `npm run lint` before any completion claim. Run `git add <exact files>` and `git commit ... -- <exact files>` from `web-app` so unrelated work never enters a commit.

## Review Focus

1. **DST / timezone boundaries.** On Toronto DST change days and around UTC midnight, date/dayType/period start/end must still refer to the local calendar date, not the server UTC date. Pinned in Task 1 tests.
2. **Today's lead-time and action-deadline boundaries.** Exactly 60 minutes is allowed; 59m59s is not. 11:15 with a morning period yields no bookable morning; confirming after period end or cancelling after start must be rejected; a past pending booking must never become reviewable. Pinned in Tasks 1, 6, 7.
3. **Double-booking / double-review races.** Two parallel writes for the same provider/date/period, the same booker/date/period across providers, or the same booking's review must leave exactly one winner and no orphan lock. Pinned in Tasks 6, 7.
4. **Malicious or ambiguous uploads and image paths.** A non-image renamed `.png`, an SVG, an oversized file, too many review photos, or `../`/unknown prefixes must not be stored/read; an email recipient name containing HTML must be escaped. Pinned in Tasks 2, 4, 7, 8.
5. **Private data in public projections and envelopes.** Public provider/search/review JSON must never contain the provider's address/coordinates/email or booking contact details; email to the provider must contain booker phone + door number, email to booker must contain only the confirmed arrival details. Pinned in Tasks 4, 5, 8, 14.

---

### Task 1: Test runner + time/availability domain

**Files:**
- Modify: `web-app/package.json`, `web-app/package-lock.json`, `web-app/next.config.ts`
- Create: `web-app/vitest.config.ts`, `web-app/src/lib/domain/types.ts`, `web-app/src/lib/domain/availability.ts`, `web-app/tests/unit/availability.test.ts`

**Interfaces:**
- Produces: `Locale`, `Period`, `DayType`, `BookingStatus`, `TimeWindow`, `Availability`, `GeoPoint` from `src/lib/domain/types.ts`.
- Produces from `src/lib/domain/availability.ts`: `PERIOD_WINDOWS`, `DEFAULT_AVAILABILITY`, `ARRIVAL_STEP_MINUTES`, `parseTimeToMinutes`, `formatMinutes`, `isValidTimeWindow`, `dayTypeForDate(date)`, `windowForDate(availability,date)`, `candidateArrivalTimes(window,period)`, `availableArrivalTimes(date,window,period,now,tz,leadMinutes)`, `bookablePeriods(date,availability,now,tz,leadMinutes)`, `periodBounds(date,period,tz)`, `isBookingDateAllowed(date,now,tz,maxDays)`, `validateArrivalTime(date,period,availabilitySnapshot,arrivalTime,now,tz)`.

- [ ] **Step 1: Install dependencies and make the scaffold deterministic.**
  From `web-app`: `npm install firebase firebase-admin zod luxon @fontsource-variable/bricolage-grotesque @fontsource-variable/instrument-sans`; `npm install -D vitest @types/luxon @playwright/test`.
  Add scripts `test` (`vitest run --config vitest.config.ts`), `test:watch`, `typecheck` (`tsc --noEmit`), `test:integration` (`vitest run --config vitest.integration.config.ts`), `test:e2e` (`playwright test`).
  Remove the unused `@dataconnect/generated` dependency/untracked `src/dataconnect-generated` sample only; leave root `dataconnect/` untouched. Remove `cacheComponents` and `partialPrefetching` from `next.config.ts` (request-time locale/auth pages need the standard dynamic rendering path); keep the Tailwind/Turbopack css rule. Add `vitest.config.ts` with `@` → `src` alias and `tests/unit/**/*.test.ts`.

- [ ] **Step 2: Write failing availability tests.** Include at least these assertions:
  - `DEFAULT_AVAILABILITY.weekday` = 09:00–17:00 enabled; weekend = 10:00–16:00 enabled.
  - `candidateArrivalTimes({enabled:true,start:"14:00",end:"18:00"},"morning")` → `[]`; the same window for afternoon → `["13:00","13:30",…,"17:30"]` only where the intersection grid starts at 14:00, i.e. `["14:00","14:30",…,"17:30"]`; `bookablePeriods("2026-12-28",…)` → `["afternoon"]` only.
  - A 09:00–17:00 window offers both periods; 09:00–11:30 offers only morning; disabled window offers neither; invalid end≤start is rejected.
  - `dayTypeForDate("2026-12-26")==="weekend"`, `"2026-12-28"==="weekday"`.
  - Toronto EST: `periodBounds("2026-03-07","morning","America/Toronto").start.toISOString()==="2026-03-07T13:00:00.000Z"`; after DST starts, `2026-03-09` morning start is `12:00:00.000Z`. Also assert a fall-back date behaves in local time rather than fixed UTC offsets.
  - At local 11:15, today's morning has no available arrival grid point with lead 60; at local 10:30 the 11:30 grid point is allowed; a past date is not bookable; +91 days is rejected, +90 is allowed.
  - `validateArrivalTime` returns `BOOKING_EXPIRED` after period end, `OUTSIDE_WINDOW` for 12:15 in morning or 18:00 in afternoon, `IN_PAST` for an arrival not strictly after `now`, and `null` for a valid future `arrivalTime`.

- [ ] **Step 3: Run `npm test` and confirm the module/signatures are missing (expected FAIL).**

- [ ] **Step 4: Implement `availability.ts` with Luxon.** Treat dates as calendar strings; parse with `DateTime.fromFormat`/`fromISO` in `APP_TIMEZONE`; never use `new Date("YYYY-MM-DD")` local parsing. `bookablePeriods` must scale from one pure overlap helper; all decision logic lives here for both client/server callers.

- [ ] **Step 5: Run `npm test` → all PASS; then `npm run typecheck` → exit 0 and commit** only the task files with message `feat: add availability domain and test runner`.

### Task 2: Geo/search/validation/image-signature domain

**Files:**
- Create: `web-app/src/lib/domain/categories.ts`, `web-app/src/lib/domain/geo.ts`, `web-app/src/lib/domain/search.ts`, `web-app/src/lib/domain/validation.ts`, `web-app/src/lib/domain/image.ts`, `web-app/tests/unit/geo-search.test.ts`, `web-app/tests/unit/validation.test.ts`

**Interfaces:**
- `CATEGORY_IDS` = `cleaning|handyman|gardening|moving|painting|pet-care|tutoring|beauty|cooking|other`; `categoryLabel(locale,id)`.
- `haversineKm(a:GeoPoint,b:GeoPoint):number`.
- `searchProviders(providers, origin, {radiusKm, query}): SearchResult[]` filters both radius constraints, sorts distance asc then `ratingAvg` desc then uid. Result includes public provider fields + `distanceKm` only.
- `validateProviderInput`, `validateBookingInput`, `validateReviewInput`, `moneyToCents` (strict max 2 decimal places), `escapeHtml`.
- `detectImageType(bytes:Uint8Array): "image/jpeg"|"image/png"|"image/webp"|null`.

- [ ] **Step 1: Write failing tests** for: Haversine 1° latitude ≈111.19 km; boundary distance included, just outside excluded; a provider within search radius but outside its own service radius excluded (and vice versa); deterministic sort with equal distances by rating; keyword matches EN/ZH category label plus customCategory/title/description, case-insensitive, trimmed, empty query returns all; `other` without customCategory fails, customCategory length 2–40 enforced, price `"12.345"`/0/negative fail, `priceCents` integer >0 accepted; allowed phone/address/door boundaries accepted and trimmed; rating 0, 6, 3.5 rejected, comment-only/rating-only/3 photos accepted, 4 photo paths rejected; image magic numbers for PNG/JPEG/WebP accepted while SVG, text renamed `.png`, empty bytes rejected; escaping `<script>` in email-bound names.
- [ ] **Step 2: Run `npm test` → FAIL (modules missing).**
- [ ] **Step 3: Implement with Zod schemas in `validation.ts`; reuse `escapeHtml` later in both Cloud Function templates. Do not import server-only modules from domain files.**
- [ ] **Step 4: `npm test` + `npm run typecheck` PASS; commit** with message `feat: add geo search validation domain`.

### Task 3: Firebase Admin/API envelope, auth, emulator test harness

**Files:**
- Modify: root `firebase.json` (emulators auth/firestore/storage/functions; keep project config), `firestore.rules`, `storage.rules`
- Create: `web-app/vitest.integration.config.ts`, `web-app/.env.example`, `web-app/src/lib/server/firebase-admin.ts`, `web-app/src/lib/server/http.ts`, `web-app/src/lib/server/auth.ts`, `web-app/src/lib/server/users.ts`, `web-app/src/app/api/me/route.ts`, `web-app/tests/integration/helpers.ts`, `web-app/tests/integration/me.test.ts`

**Interfaces:**
- `getAdminDb()`, `getAdminAuth()`, `getAdminStorage()` lazily initialize one Admin app with `GCLOUD_PROJECT`/`FIREBASE_CONFIG`/Application Default Credentials; emulator host env is respected.
- `ApiError(code,status,field?)`; `jsonError(error)`, `parseJson(request)`, `requireUser(request): Promise<{uid,email?,displayName?,picture?}>` (Bearer ID token → verifyIdToken; missing/invalid → 401 `UNAUTHENTICATED`).
- `GET /api/me → {user, isProvider}`; first call upserts `users/{uid}`. `PATCH /api/me {locale} → {user}` persists locale for email language.
- Root rules deny all client Firestore/Storage reads/writes. Emulator ports: auth 9099, firestore 8080, storage 9199, functions 5001, UI disabled for test default.

- [ ] **Step 1: Add the emulator config and env template** (`demo-localhands` is always used for emulator commands; real project IDs never used in tests). Configure `NEXT_PUBLIC_FIREBASE_*`, `NEXT_PUBLIC_USE_EMULATORS=1`, server emulator hosts, `GEOCODER_MODE=fixture`, `MAIL_MODE=outbox`, `APP_TIMEZONE=America/Toronto`, `APP_COUNTRY=CA`, `BOOKING_LEAD_MINUTES=60`, `APP_BASE_URL`.
- [ ] **Step 2: Write integration helper/tests.** Helper signs in a created emulator user through Identity Toolkit REST and returns `Authorization: Bearer <idToken>` headers. Tests call route handlers with `new Request`. Assert: no header → 401 `UNAUTHENTICATED`; valid token creates/returns `user`; second call is idempotent; PATCH locale persists; unknown route errors use `{error:{code}}` envelope.
- [ ] **Step 3: Run integration test against `firebase emulators:exec --only auth,firestore,storage --project demo-localhands "npm --prefix web-app run test:integration"` → FAIL before implementation.**
- [ ] **Step 4: Implement; rerun the same emulator command → PASS. Also `npm run typecheck` and `npm run lint`.**
- [ ] **Step 5: Commit `web-app` files** (root Firebase config is outside git) with message `feat: add firebase admin auth boundary and emulator harness`.

### Task 4: Provider onboarding backend, image storage/proxy, public profile

**Files:**
- Create: `web-app/src/lib/server/geocoder.ts`, `web-app/src/lib/server/geocoder-fixture.ts`, `web-app/src/lib/server/storage.ts`, `web-app/src/lib/server/providers.ts`, `web-app/src/app/api/provider/profile/route.ts`, `web-app/src/app/api/providers/[id]/route.ts`, `web-app/src/app/api/images/[...path]/route.ts`, `web-app/tests/integration/provider.test.ts`, `web-app/tests/fixtures/tiny-png.ts`

**Interfaces:**
- `Geocoder.geocode(query): Promise<GeocodeResult|null>` where result = `{lat,lng,formattedAddress,precision}`. `createGoogleGeocoder(apiKey,country)` uses Google Geocoding API and rejects results outside `APP_COUNTRY`; `createFixtureGeocoder()` resolves the documented test addresses/postcodes without network; `getDefaultGeocoder()` selects by env.
- `storage.ts`: `saveImage(path,bytes,contentType)`, `readImage(path)`, `deleteImage(path)`, `MAX_IMAGE_BYTES=5*1024*1024`, deterministic path builders using `providers/{uid}/work/{uuid}.{ext}` and `reviews/{bookingId}/{uuid}.{ext}`.
- `getOwnProvider(uid)`, `publicProvider(doc)` whitelist projection, `getProviderDetail(id, origin?)`.
- `GET /api/provider/profile → {profile: ownProfile|null}`; `PUT /api/provider/profile` is multipart: field `profile` = JSON of `{displayName,contactEmail,category,customCategory?,serviceTitle,description,priceCents,serviceAddress,serviceRadiusKm,availability}`, optional file `photo` (required on create, optional on update). The server always stamps configured `currency` (`CAD`). Returns own profile.
- `GET /api/providers/[id]?origin=... → {provider: public fields, distanceKm?, reviews: []}`; `GET /api/images/[...path] → bytes` only for `providers/<uid>/work/<uuid>.<ext>` and `reviews/<bookingId>/<uuid>.<ext>`.

- [ ] **Step 1: Write failing integration tests.** With a logged-in user: PUT invalid profile fails field-level; valid PUT without photo fails `PHOTO_REQUIRED`; valid tiny PNG saved, provider doc has geo coords & `locationPrecision`; own GET includes private fields; anonymous public GET has only whitelist and no email/address/coordinates/contact; image proxy returns same bytes/content-type; traversal/unknown paths → 404; replacing photo deletes old path; invalid image signature rejected. Run emulator command from Task 3 + `npm --prefix web-app run test:integration` → FAIL.
- [ ] **Step 2: Implement geocoder fixture first.** Fixture must include downtown Toronto `M5V 2T6`, central `M5B 2H1`, and full test addresses `123 King St W, Toronto, ON` / `456 Queen St W, Toronto, ON` with fixed coordinates; document them in `.env.example` comments.
- [ ] **Step 3: Implement storage + provider service + routes**; server generates random storage names, validates MIME+signature+size, uploads with Admin SDK, stores path not public raw URL. Preserve `ratingAvg/ratingCount/ratingSum` and `createdAt` on updates. DELETE old photo after successful replacement.
- [ ] **Step 4: Rerun integration/unit tests + typecheck/lint → PASS; commit** with message `feat: add provider profile media and geocoding APIs`.

### Task 5: Search and availability endpoints

**Files:**
- Create: `web-app/src/lib/server/search-service.ts`, `web-app/src/app/api/search/route.ts`, `web-app/src/lib/server/availability-service.ts`, `web-app/src/app/api/providers/[id]/availability/route.ts`, `web-app/tests/integration/search-availability.test.ts`

**Interfaces:**
- `searchNearby(address,radiusKm,query)` returns `{origin:{formattedAddress,lat,lng}, results:[...public, distanceKm]}`; radius 1–100 integer; invalid/missing address → `ADDRESS_NOT_FOUND`/`INVALID_INPUT`; guest route allowed.
- `getProviderMonth(providerId,month?)` returns `{month:"YYYY-MM", today:String, timeZone, days: Record<date,{weekday/weekend,periods:{morning:"available"|"booked"|"unavailable",afternoon:...}}>}` using fixture/real clock and slot lock doc IDs; no contact fields.

- [ ] **Step 1: Write failing tests.** Seed 3+ providers at different fixture coordinates (including one whose serviceRadius excludes the origin and one with equal distance but different rating); call `/api/search` as guest: order by distance, both rad requests respected, keyword filtering works incl. customCategory, response never includes `serviceLocation`/`contactEmail`; invalid radius/unknown address envelope; availability for a provider with weekday 14:00–18:00 has only afternoon available on a future Monday, booked lock makes the slot `booked`, disabled weekend has no available periods, weekend uses weekend window. Run → FAIL.
- [ ] **Step 2: Implement service/routes** using `searchProviders`, `getDefaultGeocoder` and Admin Firestore. Availability reads the provider availability + deterministic `slotLocks` docs for offered periods; for month boundaries use `periodBounds`/Luxon, never browser time zone.
- [ ] **Step 3: Rerun targeted tests and full unit+integration suite → PASS; own side effects are none. Commit** with message `feat: add nearby search and availability APIs`.

### Task 6: Transactional booking creation + bookings list

**Files:**
- Create: `web-app/src/lib/server/bookings.ts`, `web-app/src/app/api/bookings/route.ts`, `web-app/tests/integration/bookings.test.ts`

**Interfaces:**
- `createBooking(uid, CreateBookingInput): Promise<{bookingId}>`; `listBookings(uid, role:"booker"|"provider"): Promise<BookingView[]>`; `slotLockId(providerId,date,period)`, `bookerLockId(uid,date,period)`.
- `POST /api/bookings` JSON → 201 `{bookingId}`. Error codes: `UNAUTHENTICATED`, `INVALID_INPUT`, `PROVIDER_NOT_FOUND`, `SELF_BOOKING`, `SLOT_TAKEN`, `BOOKER_BUSY`, `SLOT_NOT_OFFERED`, `OUTSIDE_SERVICE_AREA`, `ADDRESS_NOT_FOUND`, `DATE_IN_PAST` with 400/403/404/409 as appropriate.
- `GET /api/bookings?role=booker|provider` returns viewer-authorized list (contact only to the matching provider; booker never gets someone else's contact); sorted date desc then createdAt desc.

- [ ] **Step 1: Write failing integration tests.** After seeding a provider and fixture address: valid create writes booking status `pending`, both lock docs, service/availability/contact snapshots, price cents; parallel `Promise.allSettled` of two creates for same provider/date/period → exactly one fulfilled, one `SLOT_TAKEN`, one lock/booking; same booker same date+period on a second provider → `BOOKER_BUSY`; self-booking rejected; address outside provider serviceRadius rejected; unavailable period/afternoon-only rule enforced; booking date past/booking period already ended rejected. `GET` each role only returns own rows and correct contact visibility. Run → FAIL.
- [ ] **Step 2: Implement** read both lock docs in the transaction before any write; create booking + both lock docs atomically; set timestamps with `FieldValue.serverTimestamp` or test clock; derive price/currency/title/providerName snapshot server-side from provider doc; never accept price/contact ownership from client as authority. Contact email/phone/address/door validation comes from Task 2.
- [ ] **Step 3: Rerun full integration/unit suite → PASS. Commit** with message `feat: create bookings with atomic radius and slot locks`.

### Task 7: Confirm/decline/cancel transitions + reviews and rating aggregates

**Files:**
- Modify: `web-app/src/lib/server/bookings.ts`, `web-app/src/app/api/bookings/route.ts`
- Create: `web-app/src/lib/server/reviews.ts`, `web-app/src/app/api/bookings/[id]/route.ts`, `web-app/src/app/api/bookings/[id]/review/route.ts`, `web-app/tests/integration/booking-actions.test.ts`, `web-app/tests/integration/reviews.test.ts`

**Interfaces:**
- `transitionBooking(uid, bookingId, {action:"confirm",arrivalTime}|{action:"decline"}|{action:"cancel"})`; `PATCH /api/bookings/[id]` JSON. Errors: `FORBIDDEN`, `NOT_FOUND`, `INVALID_TRANSITION`, `BOOKING_EXPIRED`, `NO_ARRIVAL_TIME_LEFT`, `OUTSIDE_WINDOW`, `IN_PAST`, `CANCEL_TOO_LATE`.
- `createReview(uid, bookingId, {rating,comment,photoPaths})`; route multipart fields `rating`, `comment?`, `photos` ≤3; errors `REVIEW_NOT_ELIGIBLE`, `REVIEW_EXISTS`, `INVALID_INPUT`, `FORBIDDEN`.
- `listBookings` adds for each viewer: `canReview`, `reviewed`; provider pending eligible rows include `arrivalOptions` (allowed future grid times); all rows include viewer-appropriate action flags. No contact leaked to wrong role.

- [ ] **Step 1: Write failing transition tests.** Only provider can confirm/decline; only booker can cancel; confirm requires valid grid arrival inside snapshot∩period and strictly after now; confirm after period end → `BOOKING_EXPIRED`; cancel after period start → `CANCEL_TOO_LATE`; decline/cancel delete both lock documents so the slot/booker becomes bookable again; confirmed is terminal; wrong-party/cross-booking attempts fail. All writes use transaction.
- [ ] **Step 2: Write failing review tests.** Pending review rejected; confirmed future booking rejected; confirmed past-period booking accepts rating-only; accepts comment + up to 3 valid photos; duplicate parallel review creates one doc and one `REVIEW_EXISTS`, aggregate becomes exactly `ratingCount=1,ratingSum=rating,ratingAvg=rating`; second valid review (different booking) updates aggregate correctly; provider cannot review own service because self-booking blocked; uploaded review path is under `reviews/{bookingId}/`; cleanup orphan files if the Firestore transaction fails.
- [ ] **Step 3: Implement transitions + reviews** in Firestore transactions. Review route validates eligibility before uploading photos; after successful transaction persists review with doc id equal to bookingId and updates provider aggregates with exact arithmetic. Rerun all tests → PASS.
- [ ] **Step 4: Commit** with message `feat: add booking actions reviews and rating aggregates`.

### Task 8: Cloud Functions emails with Resend/outbox

**Files:**
- Modify: `functions/package.json`, `functions/src/index.ts`
- Create: `functions/src/mail/templates.ts`, `functions/src/mail/send.ts`, `functions/vitest.config.ts`, `functions/test/templates.test.ts`

**Interfaces:**
- `buildBookingCreatedEmail({booking,providerLocale,baseUrl})` and `buildBookingConfirmedEmail({booking,bookerLocale,baseUrl})` return `{to,subject,html,text}`; both `en` and `zh` variants.
- `mailBookingCreated = onDocumentCreated("bookings/{bookingId}", …)`: read booking; send to provider `contactEmail` with booker name, phone, doorNumber, service address, date/period, service title, dashboard link, offline-payment note. Never send provider other bookings.
- `mailBookingConfirmed = onDocumentUpdated("bookings/{bookingId}", …)`: only fire when before.status !== confirmed and after.status === confirmed; send to `booking.contact.email` with arrivalTime/date/period/providerName/serviceTitle/dashboard link/offline-payment note. Other updates do nothing.
- `send.ts`: `MAIL_MODE=outbox` writes `mailOutbox/{autoId}` `{kind,to,locale,subject,html,text,bookingId,createdAt}`; Resend mode POSTs `https://api.resend.com/emails` with key from `defineSecret("RESEND_API_KEY")` and `MAIL_FROM`, logs structured failures without throwing away booking state.

- [ ] **Step 1: Add Vitest + `test` and `typecheck` scripts to `functions/package.json`; write failing template tests** for exact recipient selection, all required fields in both locales, HTML escaping of name/address, no provider-other-contact leakage, and presence/absence per transition status. Run `npm --prefix functions test` → FAIL.
- [ ] **Step 2: Implement templates/sender/functions**; run template tests → PASS; `npm --prefix functions run build` → exit 0.
- [ ] **Step 3: Verify triggers with the Functions Emulator in Task 14; no git commit exists for `functions/` (outside repo).**

### Task 9: i18n foundation, visual system, client Firebase auth and sign-in

**Files:**
- Create: `web-app/src/lib/i18n/resolve-locale.ts`, `web-app/src/lib/i18n/server.ts`, `web-app/src/lib/i18n/format.ts`, `web-app/src/messages/en.ts`, `web-app/src/messages/zh.ts`, `web-app/src/components/i18n-provider.tsx`, `web-app/src/components/language-switch.tsx`, `web-app/src/components/auth-provider.tsx`, `web-app/src/components/site-header.tsx`, `web-app/src/lib/client/firebase.ts`, `web-app/src/lib/client/api.ts`, `web-app/src/app/sign-in/page.tsx`, `web-app/tests/unit/i18n.test.ts`
- Modify: `web-app/src/app/layout.tsx`, `web-app/src/app/globals.css`, `web-app/package.json` (only if an icon/format package is truly needed)

**Interfaces:**
- `LOCALE_COOKIE="lh_locale"`; `resolveLocale(cookieValue,acceptLanguage): "zh"|"en"` (zh-* → zh, all other → en, cookie wins); `getServerLocale()` reads `cookies()`/`headers()` (both async in Next 16); `I18nProvider` supplies locale + typed messages + `t` formatting helpers; `formatMoney(cents,currency,locale)`, `formatDate(date,locale,tz)`, `interpolate`.
- `AuthProvider` exposes `{user,loading,getIdToken,signInWithGoogle,signInWithApple,signInWithDevEmail,signOut}`; Firebase client initialized lazily from `NEXT_PUBLIC_FIREBASE_*`; `connectAuthEmulator` only when `NEXT_PUBLIC_USE_EMULATORS==="1"`.
- `apiRequest<T>(path,{method,body,token,formData?})` throws `ApiClientError{code,field,status}`; attaches JSON or multipart correctly.
- Sign-in route supports `?next=` only for same-origin relative paths. Google/Apple errors map to localized generic auth error. Dev email/password form renders only when emulator flag is on.

- [ ] **Step 1: Write failing locale tests** for `zh-CN`, `zh-TW`, `en-CA`, `fr-CA` fallback, cookie override, malformed cookie. Implement i18n and run PASS.
- [ ] **Step 2: Read the current frontend-design skill guidance again and set CSS foundation.** Replace scaffold CSS with Tailwind 4 token system: cool paper (`#F4F7F2`), ink (`#12243A`), cobalt (`#2E5BFF`), signal yellow (`#FFD447`), leaf green (`#0D7A5F`), coral error (`#D64545`); display face Bricolage Grotesque Variable, body Instrument Sans Variable, Chinese system fallback; base font sizes, visible focus ring, selection color, reduced-motion rule, no gradient/blob default. Update `layout.tsx` metadata/title/favicon description, initial html `lang`, provider nesting.
- [ ] **Step 3: Build client auth + header + sign-in page.** Header has wordmark, search, “Offer your skills”/“发布服务”, dashboard, language switch, auth state. All strings go through typed en/zh dictionaries (zh object satisfies the same type as en). `useSearchParams` pages wrap their client view in `<Suspense>`.
- [ ] **Step 4: Verify via `npm run typecheck`, `npm run lint`, `npm run build` (no cacheComponents). Commit** with message `feat: add bilingual shell and firebase client auth`.

### Task 10: Landing + search results UI

**Files:**
- Create: `web-app/src/components/search-form.tsx`, `web-app/src/components/search-result-card.tsx`, `web-app/src/components/star-rating.tsx`, `web-app/src/app/search/page.tsx`
- Modify: `web-app/src/app/page.tsx`, `web-app/src/messages/en.ts`, `web-app/src/messages/zh.ts`
- (Before coding, retrieve Modern Web Guidance for forms / search / focus behavior.)

**Interfaces:**
- `SearchForm({initial?:{address,radiusKm,q}})` labels address/postal, radius, keyword and navigates to `/search?address=…&radiusKm=…&q=…`; radius numeric 1–100 with choices 5/10/25/50; address required; keyword optional.
- `/search` client view reads URL params through `useSearchParams` inside Suspense, debounced fetch `/api/search`, cancellable with AbortController; renders loading skeleton, accessible error alert, zero-results invitation, result count, origin label and cards sorted as returned.
- `SearchResultCard` displays work photo, title, localized category/custom, price (CAD Intl), 1-decimal average + review count, distance, description snippet and link to `/providers/{uid}?origin=<address>`.
- Landing shows the distinctive “Ask the block / 问问街坊” field-guide hero with CSS neighborhood radius rings and the same search form; one restrained motion or none, reduced-motion safe; no unsupported trust/payment claims.

- [ ] **Step 1: Write/append en+zh message namespaces first; compile will fail until keys exist in both.**
- [ ] **Step 2: Implement components/page, image `alt`, labelled inputs with `aria-describedby` for errors, 44px targets.**
- [ ] **Step 3: Run typecheck/lint/build; use Playwright CLI or a temporary dev smoke check if available to inspect desktop + mobile screenshots; fix obvious layout issues. Commit** with message `feat: add neighbourhood search experience`.

### Task 11: Provider detail, calendar selection, booking request UI

**Files:**
- Create: `web-app/src/components/booking-calendar.tsx`, `web-app/src/components/booking-request-form.tsx`, `web-app/src/app/providers/[id]/page.tsx`, `web-app/src/app/providers/[id]/book/page.tsx`
- Modify: `web-app/src/messages/en.ts`, `web-app/src/messages/zh.ts`
- (Retrieve Modern Web Guidance for date/calendar or dialog-like choice, form validation, and error announcement before coding.)

**Interfaces:**
- Detail view loads `/api/providers/{id}?origin=`; shows work photo, service title/category, local price, average/count, description, service radius/distance, reviews (star, comment, review-photo thumbnails, rating-only rows).
- `BookingCalendar({providerId,onSelect})`/page state fetches `/api/providers/{id}/availability` (initial no month → market current month; prev/next pass `YYYY-MM`), renders a semantic calendar grid with month controls; dates before today/past max disabled; each available date exposes buttons for morning/afternoon with `aria-pressed`, booked/unavailable disabled; shows loading/error; no selection of a status ≠ available.
- `/providers/[id]/book?date=YYYY-MM-DD&period=morning|afternoon&origin=...`: if not signed in show sign-in CTA with safe `next` retaining this URL; signed-in shows booking summary and required form (`bookerName`, `email`, `phone`, `address` default origin, `doorNumber`, optional `note`). Submits JSON POST `/api/bookings` with ID token; maps `SLOT_TAKEN`/`BOOKER_BUSY`/other codes to localized `role="alert"`; success shows offline-payment notice and links to dashboard/provider.

- [ ] **Step 1: Implement calendar + booking form** with uncontrolled inputs where practical, client validation mirroring domain messages, disable submit while pending.
- [ ] **Step 2: Verify keyboard flow (month buttons, slot buttons, form) and typecheck/lint/build. Commit** with message `feat: add provider calendar and booking flow`.

### Task 12: Provider onboarding/edit UI

**Files:**
- Create: `web-app/src/components/provider-profile-form.tsx`, `web-app/src/app/provider/onboarding/page.tsx`
- Modify: `web-app/src/messages/en.ts`, `web-app/src/messages/zh.ts`

**Interfaces:**
- Signed-out view shows sign-in prompt with return link. Signed-in view GETs `/api/provider/profile` and fills existing values.
- Form sections: displayName, contactEmail, category select (10 localized labels; customCategory only when category=other), serviceTitle, description, price decimal string→cents, address/postal, serviceRadiusKm, weekday/weekend enabled checkbox + start/end `<input type="time">`, photo file input (accept image/jpeg/png/webp) with preview via object URL.
- On submit build `FormData` with `profile` JSON and optional `photo`; PUT `/api/provider/profile`; on success show saved status + link to public listing/dashboard; field errors mapped to localized inline message and focus first invalid field. Update copy covers exact 30-min/lead-time rule in plain language.

- [ ] **Step 1: Implement form and page**; ensure new profile without photo surfaces photo error, editing with existing photo allows save without re-upload. Verify typecheck/lint/build. Commit with message `feat: add provider onboarding and service settings`.

### Task 13: Dashboards, booking actions, review submission UI

**Files:**
- Create: `web-app/src/components/booker-bookings.tsx`, `web-app/src/components/provider-bookings.tsx`, `web-app/src/components/booking-actions.tsx`, `web-app/src/components/review-form.tsx`, `web-app/src/app/dashboard/page.tsx`
- Modify: `web-app/src/messages/en.ts`, `web-app/src/messages/zh.ts`

**Interfaces:**
- `/dashboard` client view: sign-in gate; fetches `/api/bookings?role=booker` and `?role=provider` (provider list returns `{isProvider:false,bookings:[]}` or an empty state when no profile; show “Offer your skills” CTA). Two tabs “My bookings” / “Requests for me” with counts; refresh after any action.
- `ProviderBookings`: each row shows booker contact phone + doorNumber + service address only for that provider, service/date/period/price/status; pending eligible rows show arrival `<select>` from server `arrivalOptions`, Confirm + Decline; confirmed shows arrival time; acted/expired rows disabled.
- `BookerBookings`: shows provider name/title/date/period/status/arrivalTime if confirmed, “Cancel booking” for eligible pending, offline-payment notice; `canReview` shows `ReviewForm`; already reviewed shows confirmation.
- `ReviewForm`: required accessible 1–5 star radio group (localized labels), optional textarea, optional up to 3 photo files; client validates rating required; POST multipart to `/api/bookings/{id}/review`; errors localized inline; success refresh.
- `BookingActions` PATCHes `/api/bookings/{id}` with token, uses server-calculated eligibility only, refreshes on success; avoids double-submit.

- [ ] **Step 1: Implement components/pages** using existing `Card`/tokens and messages; status labels (`pending`, `confirmed`, `declined`, `cancelled`, computed expired) all bilingual.
- [ ] **Step 2: Verify typecheck/lint/build; commit** with message `feat: add bilingual dashboards confirmations and reviews`.

### Task 14: End-to-end proof, visual QA, docs, App Hosting config

**Files:**
- Create: `web-app/playwright.config.ts`, `web-app/tests/e2e/localhands.spec.ts`, `web-app/tests/e2e/seed.ts`, optional `web-app/scripts/run-e2e.*`, `web-app/README.md` replacement
- Modify: root `firebase.json` (`apphosting.rootDir` to `/web-app`, per `firebase-app-hosting-basics` guidance), `apphosting.yaml`/move to app dir if required, root docs; no production deploy.

**Interfaces / flow:**
- Playwright `webServer` launches Next dev on 3000 with emulator env; test script is invoked by `firebase emulators:exec --only auth,firestore,storage,functions --project demo-localhands` from repo root. Test bootstrap creates provider/booker auth users and required fixture data via Admin SDK; cleans collections before run.
- E2E assertions, at minimum:
  1. Chinese browser locale → Chinese headings/buttons and `<html lang="zh">`; manual switch to English persists after reload; no mixed keys.
  2. Provider signs in through the dev-only email/password form, onboards with `123 King St W, Toronto, ON` fixture address, 15km radius, weekday 09:00–17:00/weekend disabled or 10–16, uploads a real PNG fixture, saves; own calendar/search appears.
  3. Guest searches `M5V 2T6`, radius 10km, keyword matching provider; order verifies near-to-far and card shows title/price/rating; choose next eligible weekday (or a fixed future date inserted by seed), confirm afternoon-only provider yields only afternoon.
  4. Booker logs in, opens provider detail, picks morning date, submits contact with unique phone + `Unit 7`, sees pending confirmation; a second parallel/repeat booking for same slot shows the localized unavailable message; provider can also see booker phone and `Unit 7` in dashboard and outbox email; booker email contains arrival time and offline notice.
  5. Provider confirms with valid arrival time; booker sees confirmed status and arrival time; confirmation email outbox exists only after transition.
  6. Confirm that a second account attempting the same provider/date/period is rejected (`SLOT_TAKEN`), and same booker trying a different provider for the same date/period is rejected (`BOOKER_BUSY`).
  7. Stored past confirmed booking shows review CTA; submit rating + comment + one photo; then rating-only review for a second booking; provider detail and search avg/count update; reload persists.
  8. Check a mobile viewport screenshot for landing/search/detail/dashboard and keyboard check for date buttons; no horizontal overflow at 390px.
- Docs: setup from clean clone, env variables, emulator commands, seed/fixtures addresses, Google/Apple enablement (including Apple private relay), Resend + Google Maps keys, `npm run` commands, App Hosting deploy steps and warning not executed.

- [ ] **Step 1: Build functions, configure emulators with outbox, add Playwright config/specs; run E2E once before final UI fixes to expose defects.**
- [ ] **Step 2: Fix any UI/API issues via `systematic-debugging`; rerun until all E2E assertions pass. Capture and inspect screenshots with `read_image`; revise visual hierarchy/spacing/copy rather than accepting default templates.**
- [ ] **Step 3: Final verification commands and evidence:** `npm --prefix web-app run typecheck`, `npm --prefix web-app run lint`, `npm --prefix web-app test`, emulator integration command, `npm --prefix functions test && npm --prefix functions run build`, E2E command, `npm --prefix web-app run build`. Every command must exit 0 in the final working tree.
- [ ] **Step 4: Commit all web-app changes by explicit path** (including this plan/spec already committed) with message `feat: ship LocalHands bilingual neighbourhood marketplace`. Do not deploy. Update goal to complete only with test evidence.
