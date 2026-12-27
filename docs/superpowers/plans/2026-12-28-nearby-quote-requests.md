# Nearby Quote Requests Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When nearby search returns 0 services, let a signed-in user publish a photo/budget quote request; eligible providers see it within their largest service radius, submit an in-platform quote, and the publisher can close the request or select one quote.

**Architecture:** Add two isolated Firestore paths (`quoteRequests/{id}` and its `quotes/{providerId}` subcollection) with authenticated Next.js route handlers. Use the existing Auth, geocoder, distance, image compression/storage, error and i18n utilities. Then add dashboard tabs and search empty-state entry points in both the Next.js client and the Expo React Native client.

**Tech Stack:** Next.js 16 App Router, TypeScript, Firebase Admin Auth/Firestore/Storage, existing Vitest integration tests and Playwright E2E; Expo React Native + TypeScript for the mobile client.

**Spec:** `C:\LocalHands\web-app\docs\superpowers\specs\2026-12-28-nearby-quote-requests-design.md`

## Global Constraints

- Search CTA only when the search completed with 0 results; preserve the existing “Offer your skills” secondary action.
- Independent quote requests must never modify `bookings`, calendar locks, booking emails, or existing provider profile documents.
- Budget and quote amounts are integer CAD cents in `[100, 10_000_000]`; no float arithmetic in stored data.
- A provider has at most one quote per request, identified by provider uid; can update it only while request is `open`.
- Nearby eligibility is computed server-side from the provider record: `max(service.services[].serviceRadiusKm)` and straight-line distance from the provider's `serviceLocation` to the request's re-geocoded service location. No category filter.
- Before selection, only the publisher sees all quotes and only each provider sees their own quote; contact email/phone/full address is withheld from providers until their quote is selected. Photo access is restricted to owner, eligible providers, or providers with an existing quote.
- Selecting a quote ends the request (`awarded`), records `selectedQuoteId`, exposes only selected provider contact to owner and booker contact to selected provider; does not auto-create a booking, charge, or send notification.
- Closing or awarding is final in this version. Other providers can no longer submit/update quotes; closed/awarded-to-others rows disappear from “附近的请求”.
- New user-facing copy is added in English and Simplified Chinese for both clients; no new server secrets or cloud functions.
- Keep existing tests green and run typecheck, lint, unit, build, integration, and relevant E2E; mobile must typecheck, unit-test pure helpers, and import the iOS JS bundle.

## Review Focus

- A provider exactly at the radius boundary sees the request; one just outside does not, and a provider without services/non-provider gets no nearby list or write access.
- Contact details and protected photo do not leak before selection or to an out-of-radius provider; owner can always see their own request photo.
- Concurrent select/close/submit races settle transactionally: one selected quote only; no late quote after close/award.
- Invalid/foreign/stale quote ids, duplicate/updated quotes and out-of-role PATCH actions return clear client errors without changing state.
- Web and mobile send forms that the server's strict schema actually accepts, including amount string conversion and multipart field name/photo upload.

---

### Task 1: Domain types, validation and pure eligibility helpers (TDD)

**Files:**
- Create: `src/lib/domain/quote-requests.ts`
- Test: `tests/unit/quote-requests.test.ts`

**Interfaces:**
- Consumes: `CATEGORY_IDS` not needed; `zod`, existing `ApiError` only in server, `Period`/`Locale` types where relevant.
- Produces:
  - `QUOTE_BUDGET_MIN_CENTS = 100`, `QUOTE_BUDGET_MAX_CENTS = 10_000_000`, `QUOTE_MESSAGE_MAX_LENGTH = 500`, `QUOTE_TITLE_MAX_LENGTH = 100`, `QUOTE_DESCRIPTION_MAX_LENGTH = 1000`.
  - `quoteRequestInputSchema` parses `{title,description,budgetCents,contact:{bookerName,email,phone,address,doorNumber,note?}}`; `quoteRequestCreateSchema` wraps it with `serviceAddress` for server geocoding; `quoteInquirySchema` parses `{amountCents,message?}`; `quotePatchSchema` accepts `{action:"close"}` or `{action:"selectQuote",quoteId}`.
  - `normalizeBudgetToCents(value: string | number): number | null` for UI/tests (accepts at most 2 decimal places, positive).
  - `maximumServiceRadiusKm(services: readonly { serviceRadiusKm: number }[]): number` (0 when empty).
  - `isQuoteReachable(distanceKm: number, maxRadiusKm: number): boolean` using `distanceKm <= maxRadiusKm`.

- [ ] Write failing unit tests for budget parsing (valid integer/2 decimals, zero, negative, > max, >2 decimals, NaN), request schema trim/limits/strict extra fields, quote message limit, max-radius, boundary inclusion/exclusion and zero radius.
- [ ] Run `npx vitest run tests/unit/quote-requests.test.ts`; expect module/not-found failures.
- [ ] Implement the schemas/constants/helpers in `src/lib/domain/quote-requests.ts`; reuse the existing email/phone rules from `validation.ts` without changing existing booking schemas.
- [ ] Re-run the focused test; then run `npm run typecheck`.
- [ ] Commit only these files with `feat: add quote request validation and reach helpers`.

### Task 2: Firestore quote request server service (TDD)

**Files:**
- Create: `src/lib/server/quote-requests.ts`
- Test: `tests/integration/quote-requests.test.ts` (or split photo/quote tests under same prefix)
- Reuse: `getAdminDb`, `requireUser`, `getProviderRecord`, `geocode`, `haversineKm`, `compressImageForStorage`, `saveImage`/`readImage`, `ApiError`, `ProviderRecord` helpers; read exact existing storage path conventions before writing.

**Interfaces:**
- Produces exported server types:
  - `QuoteStatus = "open" | "awarded" | "closed"`; `QuoteView` `{ id, providerId, providerName, amountCents, currency:"CAD", message, status:"submitted"|"selected"|"not_selected", createdAt:string|null, updatedAt:string|null, providerContact?:{email:string;phone:string|null}|null }`.
  - `QuoteRequestView` `{ id, bookerId, title, description, budgetCents, currency:"CAD", hasPhoto, serviceArea, status, createdAt, updatedAt, selectedQuoteId, isOwner, distanceKm?, contact: QuoteContactView|null, quotes?: QuoteView[], myQuote?: QuoteView|null }`.
  - `QuoteContactView = { bookerName, email, phone, address, doorNumber, note?:string }`.
  - `createQuoteRequest(uid, input: QuoteRequestCreateInput, photo?: PreparedQuotePhoto): Promise<QuoteRequestView>`.
  - `listOwnQuoteRequests(uid): Promise<QuoteRequestView[]>` (newest first, include quotes; owner contact always present; providerContact only on selected quote).
  - `listNearbyQuoteRequests(uid): Promise<{maxServiceRadiusKm:number; requests:QuoteRequestView[]}>`; non-provider returns empty list; open in-range plus awarded where `selectedQuoteId===uid`, sorted by distance; contact only for awarded-to-self, `myQuote` for own quote; budget/photo/title/description/distance and provider name only otherwise.
  - `submitQuote(uid, requestId, input): Promise<QuoteView>`; upsert own quote via transaction, request must open and provider in range; quote amount/currency/message/time; response hides contacts.
  - `selectQuote(uid, requestId, quoteId): Promise<QuoteRequestView>`; `closeQuoteRequest(uid,requestId): Promise<QuoteRequestView>`; transaction, owner only.
  - `readQuoteRequestPhoto(uid, requestId): Promise<{bytes:Uint8Array; contentType:ImageMimeType}>`; owner or provider who can see that request; out-of-scope returns NOT_FOUND.
  - `toQuoteRequestView(...)`/`quoteRequestToRecord` internal helpers maybe exported for unit tests only if already pattern does.
- Persist exact fields in spec; `quoteRequests` and `quoteRequests/{id}/quotes/{providerId}`. Use `serverTimestamp`/`Timestamp` and ISO stringify helpers similar to bookings.
- Request listing owner: include quote provider snapshot, and only selected provider contact from current provider record (`contactEmail`, `contactPhone`); for non-selected quotes omit contact.
- Nearby listing: only provider record exists; compute max radius from all services; request location is geocoded on create. Do not expose exact address/contact fields for open request views (set `contact:null`, omit door/address). `serviceArea` is a public label such as city/last part of formatted address? Simplest: `serviceArea: formattedAddress` would leak exact address; use a coarse `city`? Existing geocoder only returns `formattedAddress`; plan: server can return `serviceArea` as a neighbourhood-level label derived from first comma-separated component? Must not leak exact door. Choose `serviceArea` = last comma-separated locality (e.g. "Toronto, ON") or empty if missing; store `serviceArea` separately derived from geocoder result? We'll add `serviceArea: formatServiceArea(formattedAddress)` in domain helper, tests assert no street/number. 
- Validation: request owner/current provider/max radius/status/open, quote id exists for request, amount integer CAD cents range, message max length, no self-quote (provider uid != request.bookerId), request fields strict; geocoder null -> ADDRESS_NOT_FOUND; photo optional and processed same as booking (`PreparedQuotePhoto` `{bytes,contentType}` or use existing `PreparedBookingPhoto` type if compatible). Safe photo path under `quoteRequests/{id}/...`.

- [ ] Add integration tests with real Firebase Auth token helper: create user(s), provider seed with two services radii e.g. 5 and 15, geocode addresses via existing fixture/demo or mocked geocoder pattern. Test:
  - post request as auth, photo true, budget, owner list, returned contact.
  - no auth -> 401; invalid amount/title/address/image -> clear errors; no stored record.
  - nearby eligible provider max radius boundary: provider at exact radius sees, outside/zero radius does not, nonprovider empty.
  - nearby payload hides email, phone, door number, exact street; photo endpoint owner/eligible/200, unrelated auth/out-of-radius/quote-less unauthorized 404.
  - submit quote upsert for eligible provider; one row per provider; updating amount while open changes same row; invalid amount/message, out-of-radius, owner self, nonprovider rejected; after award/close rejected.
  - owner list quotes only own requests; quotes include provider name/amount/message; selected provider contact only after select; selecting quote only owner, only same request quote, one time; other quotes not selected; close only owner/open and no further quotes; nearby hides awarded-to-other/closed.
  - concurrent selection/quote race has one winner.
- [ ] Run focused integration command `firebase emulators:exec --only auth,firestore,storage --project demo-localhands "npm --prefix web-app run test:integration -- tests/integration/quote-requests.test.ts"` from `C:\LocalHands`; confirm failures first.
- [ ] Implement `src/lib/server/quote-requests.ts`, matching existing HTTP helper conventions and error codes.
- [ ] Re-run focused integration; run `npm run typecheck`; commit server service and tests.

### Task 3: Next.js route handlers for quote requests, quotes and photo

**Files:**
- Create: `src/app/api/quote-requests/route.ts`, `src/app/api/quote-requests/[id]/route.ts`, `src/app/api/quote-requests/[id]/quotes/route.ts`, `src/app/api/quote-requests/[id]/photo/route.ts`
- Test: extend `tests/integration/quote-requests.test.ts` with HTTP-level tests (auth, multipart, JSON, response codes).
- Reuse: `requireUser`, `jsonError`, `parseJson`, `readFormDataBounded`, `compressImageForStorage`, `ApiError`.

**Interfaces:**
- `GET /api/quote-requests?scope=mine|nearby` -> `{requests, maxServiceRadiusKm?}`; missing scope defaults mine; invalid scope 400. Requires auth; nearby nonprovider `{requests:[], maxServiceRadiusKm:0}`.
- `POST /api/quote-requests`: multipart `profile` equivalent? Exact contract: form field `request` containing JSON payload and optional single `photo`; or `application/json` for no-photo. Accept both for API tests and UI; max body via `MAX_QUOTE_REQUEST_BODY_BYTES` (same bounded sizes as booking plus overhead). Return 201 `{request: QuoteRequestView}`.
- `PATCH /api/quote-requests/[id]`: JSON `{action:"close"}` or `{action:"selectQuote",quoteId}` -> `{request: QuoteRequestView}`.
- `POST /api/quote-requests/[id]/quotes`: JSON `{amountCents,message?}` -> 201 or 200 `{quote: QuoteView}` for upsert; preserve exact status.
- `GET /api/quote-requests/[id]/photo`: auth -> image bytes + content-type; 404 for unauthorized/missing.

- [ ] Write HTTP-level failing tests for each status and response key using Request objects or start test server pattern used by current integration tests.
- [ ] Implement route handlers with exact error conversion (auth 401, invalid 400, out-of-range 403 or NOT_FOUND as service decides; document chosen code in tests and UI mapping).
- [ ] Run focused tests + existing `npm test`; commit `feat: add quote request REST endpoints`.

### Task 4: Web search zero-result entry, new quote form and success flow

**Files:**
- Modify: `src/app/search/page.tsx`, `src/app/globals.css`, `src/messages/en.ts`, `src/messages/zh.ts`, maybe `src/components/search-empty.tsx` new.
- Create: `src/app/requests/new/page.tsx` server wrapper + `src/components/quote-request-form.tsx` client.
- Test: `tests/unit` for helper copy maybe not required; E2E later Task 6; run typecheck/lint.

**Interfaces:**
- Search zero state has link `href="/requests/new?address=<encoded search address>&q=<encoded keyword>"` with primary label; existing “Offer your skills” remains secondary.
- Server page reads `searchParams.address`, `q`, app base URL not needed; passes initial draft to client form.
- Client form uses `useAuth`, `getIdToken`, `apiRequest` with multipart FormData (`request` JSON + optional `photo`, blob) like provider form; fields per spec; reuse `Field`-style CSS and classes; preselect current locale copy.
- On success show status confirmation and link to `/dashboard?view=quotes`; preserve user errors. For unauth/anonymous? existing booking uses anonymous allowed; form shows sign-in gate for signed-out with `next=/requests/new?...`.
- Inline link back to search and existing CTA behavior. Budget parser `normalizeBudgetToCents` from Task 1.
- Add bilingual copy under `search.emptyAskQuote`, `quoteRequest.*` keys. Use `t` typed messages.

- [ ] Write failing E2E/selector test? At minimum add a Playwright test skeleton in `tests/e2e/quote-requests.spec.ts` (red because route absent), then implement.
- [ ] Add zero-state CTA and form page.
- [ ] Run `npm run typecheck`, `npm run lint`, targeted E2E search-zero flow with emulator later; commit `feat: add web quote request publish flow`.

### Task 5: Web dashboard “我的询价” and provider “附近的请求”

**Files:**
- Modify: `src/app/dashboard/page.tsx` parse `view=quotes|nearby|provider|booker`, `src/app/dashboard/dashboard-client.tsx`, `src/app/globals.css`, messages en/zh.
- Create: `src/components/quote-request-list.tsx` (owner/nearby reusable), `src/components/quote-request-card.tsx` (or split owner/provider parts), maybe `src/components/protected-quote-photo.tsx`.
- Test: `tests/e2e/quote-requests.spec.ts` full flow; maybe components not unit-tested like existing booking components.

**Interfaces:**
- `DashboardView = "booker" | "provider" | "quotes" | "nearby"`; initial view only allowed for signed-in provider for provider/nearby? Nonprovider/guest never sees nearby tab; if query view=nearby as nonprovider fallback quotes or booker. Provider sees `ProviderBookings` for `provider`; all signed-in see `QuotesOwnerPanel` for quotes; providers see `NearbyQuoteRequestsPanel` for nearby. Existing requests tab hidden for nonproviders remains.
- On SignedInDashboard load in parallel: existing `/api/me`, bookings roles plus `/api/quote-requests?scope=mine`; only if isProvider also `/api/quote-requests?scope=nearby`. To avoid double call after `me`, sequential me first then Promise.all; keep loading/error behavior. Refresh after quote create/close/select or quote submit.
- Tabs show counts: existing counts; my quote count; nearby request count (open + selected? count all returned). Active tab `aria-pressed`.
- Owner panel: cards with title, budget, status, photo protected fetch blob; quotes list; “选择此报价” with confirmation dialog? Use button and clear status; close button with `window.confirm`? For accessibility use inline two-step confirmation or existing alertdialog pattern. Implement two-step state `confirmCloseId` with `role="alertdialog"` or simple `window.confirm` not accessible—prefer in-card confirm buttons. Owner can view selected provider email/phone links.
- Provider nearby panel: explanatory copy max radius; list cards with photo, title, description, budget, distance, service area (coarse), requester display name; own quote status; quote form amount/message (prefill own quote), submit/update; awarded-to-me shows booker contact mailto/tel/address; no contact otherwise. Use protected photo fetch helper with `Authorization: Bearer`.
- API error mapping clear localized strings; refresh after successful mutations; loading states; empty states with link to search / offer.

- [ ] Add failing E2E flow for provider/owner tabs (Task 6 can be same test file, but red before UI).
- [ ] Implement dashboard state/components/styles/messages; ensure nonproviders still don't see provider tabs and guest `/dashboard?view=nearby` remains gate.
- [ ] Run typecheck/lint/unit/build; commit `feat: add quote request dashboard and nearby provider quotes`.

### Task 6: Web E2E coverage and regression verification

**Files:**
- Create: `tests/e2e/quote-requests.spec.ts`; maybe extend `tests/e2e/helpers.ts` for quote test seed helpers only if needed; docs/screenshots optional.

**Test flow:**
- Guest search with address/radius yielding no results → “发布询价需求/Ask for a quote” CTA visible; search with results does not show CTA.
- Sign up publisher via existing helper; publish quote with title/description/contact/address/door/note, budget CAD e.g. 125.50, upload object photo; success; owner card shows pending/open and photo.
- Seed provider A with two services radii e.g. 4 and 12 and provider B radius 2. Provider A signs in → “附近的请求” shows request; provider B does not; nonprovider has no nearby tab; provider sees no publisher email/phone before selection.
- Provider A submits quote 120.00 + message; updates/duplicate doesn't create duplicate row; maybe button says update.
- Publisher “我的询价” sees quote provider name/amount/message; selects with confirm; status awarded, other quote marked not selected; provider A now sees publisher contact and selected state; new quote request after award via API or UI not allowed (maybe test API direct).
- Close flow on second request; verify no longer nearby and cannot quote. Maybe search zero only.
- Run targeted E2E under emulator; then full `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`, full integration if fast, and existing E2E suite (at least impacted + full if time). Record actual results honestly.
- [ ] Write/red/green; commit `test: cover nearby quote workflow end to end`.

### Task 7: Sync Expo mobile client with quote API and new UX

**Files:**
- Modify mobile: `lib/types.ts`, `lib/api.ts` if helper needed, `components/booking-photo.tsx` pattern or new `components/quote-photo.tsx`, `app/(tabs)/index.tsx` search empty CTA, `app/(tabs)/bookings.tsx` add quotes/nearby tabs or section, `components/...` quote forms/cards, `app/_layout.tsx` stack route(s), `messages/en.ts`, `messages/zh.ts`, docs/README.
- Create: mobile `lib/quote-requests.ts` pure helpers if amount formatting/eligibility/view labels; `app/request-quote.tsx` or `app/requests/new.tsx`; `components/quote-request-form.tsx`, `components/quote-request-card.tsx`, `components/nearby-quote-card.tsx`, `components/protected-photo.tsx`.

**Interfaces / behavior:**
- Extend mobile types with `QuoteRequestView`, `QuoteView`, `QuoteStatus`; API calls with bearer. 
- Search 0 state: CTA to `/request-quote?address=...&q=...`; no CTA with results.
- Quote form mirrors web fields, uses `expo-image-picker`, `FormData` field `request` JSON + `photo`, budget parsing shared JS helper or local `parseBudgetToCents` with unit test; auth gate next path; success → `/bookings` quotes tab (maybe pass `tab=quotes` route param or state after router). Could use tab param `view=quotes`.
- Mobile bookings screen: add tabs buttons for “我的预订/收到的请求/我的询价/附近的请求” conditioned `isProvider` and nonprovider; fetch quote lists from `/api/quote-requests?scope=mine|nearby`; render owner quote cards with quote list/select/close; nearby card with quote form amount/message + protected image headers + contact only if awarded.
- Messages reuse keys from web copied files; mobile messages currently copies of web; add same new keys to both copies. Keep all EN/ZH.
- [ ] Add pure mobile tests for budget parsing / selected quote label; run `npm run typecheck`, `npm test`, `npx expo-doctor`, `npx expo export --platform ios --output-dir dist-ios --no-bytecode --clear`; report 1222→new module count honestly.
- [ ] Commit in mobile repo; note no simulator/App Store build (hardware/account restrictions). Update `docs/LOCAL_TESTING.md`/README if needed.

### Task 8: Documentation, final verification and deployment

**Files:**
- Modify: `web-app/README.md`, mobile `README.md`/docs, maybe spec status line; no functions changes.

**Steps:**
- [ ] Update README with quote request flow, API endpoints, eligibility rule, selection privacy, and mobile parity note.
- [ ] Freshly review diff for security (contact leak, photo authorization, transaction), app-store unrelated changes not touched.
- [ ] Run web `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`; focused + full integration and E2E as feasible; mobile suite.
- [ ] Commit on feature branch; fast-forward merge to `main`; push; wait App Hosting rollout success; live smoke public pages and key route (list endpoints require auth so check unauth 401/302 expected); no Functions deploy unless backend changed (it didn't).
- [ ] Final report in Chinese: changes, verification evidence, commit/rollout, limitations (no native mobile runtime, no notifications/auto-booking).
