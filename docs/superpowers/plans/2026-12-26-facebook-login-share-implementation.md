# Facebook Login and Review Sharing Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Prepare a feature-flagged Facebook sign-in button using Firebase and make the review form default to opening Facebook's sharing dialog after a successful review, while allowing users to opt out.

**Architecture:** Firebase `FacebookAuthProvider` popup sign-in is gated by `NEXT_PUBLIC_FACEBOOK_LOGIN_ENABLED`. Review checkout stays unchanged; a default-checked checkbox in `ReviewForm` pre-opens a blank popup before the async request and sends it to Facebook's sharer URL only after the review succeeds. Public review URLs are built from server `APP_BASE_URL` and service identity only.

**Tech Stack:** Next.js 16 server/client components, Firebase Web SDK, React, Playwright, Vitest, CSS.

**Spec:** `docs/superpowers/specs/2026-12-26-facebook-login-share-design.md`

## Global Constraints

- Facebook login button is visible only when `NEXT_PUBLIC_FACEBOOK_LOGIN_ENABLED === "1"`; production `apphosting.yaml` value is `"0"` until Meta + Firebase console configuration is complete.
- App ID/App Secret are configured only in Meta/Firebase console; App Secret never enters repo, client env, or logs. No Facebook access token is persisted.
- Share checkbox defaults to checked; unchecked means no popup and no navigation.
- Share only after successful review API response, never on failure; no Graph auto-post/publish permissions.
- Share URL is `{APP_BASE_URL}/providers/{providerId}?service={serviceId}#reviews`; no booker contact, booking ID, private photos, or tokens.
- Popup must not retain `window.opener`; blank popup text uses `textContent` only.
- Existing email/Google/Apple/anonymous behavior and review data/API must not regress.

## Review Focus

- User unchecks Facebook sharing before submitting: review saves normally with no popup. Covered by second seeded review E2E.
- Review API fails while share was checked: blank popup closes and no Facebook URL opens; existing error text remains. Existing error coverage plus explicit popup close implementation/review.
- Popup blocked (`window.open` returns null) on a checked successful review: same-tab navigation to Facebook sharer URL as fallback; review remains saved. Implementation/review check.
- Special characters/IDN in provider/service IDs and `#reviews` URL fragment: share `u` round-trips to exact public URL. Covered by unit tests.
- Facebook flag off in production: only Google button shows; existing E2E count changes under flag-on test env only. Production yaml + live smoke.

---

### Task 1: Gated Facebook sign-in button and Firebase provider

**Files:**
- Modify: `src/components/auth-provider.tsx`
- Modify: `src/app/sign-in/page.tsx`
- Modify: `src/messages/en.ts`, `src/messages/zh.ts`
- Modify: `apphosting.yaml`, `.env.example`, `tests/e2e/env.ts`, `tests/e2e/localhands.spec.ts` (auth button count/label assertion)
- Create: `docs/facebook-integration-setup.md`

**Interfaces:**
- Produces `AuthContextValue.signInWithFacebook: () => Promise<void>`.
- Consumes existing `run(kind, action)` and `pending` flow in sign-in page.
- Env: `NEXT_PUBLIC_FACEBOOK_LOGIN_ENABLED` exact string `"1"` enables UI; yaml default `"0"`.

- [ ] **Step 1: Add a failing E2E assertion** in the main journey's sign-in step expecting two `.auth-provider-button` controls and a `Continue with Facebook` button. Set E2E env `NEXT_PUBLIC_FACEBOOK_LOGIN_ENABLED: "1"`. Run targeted main E2E; expect RED because only Google renders.
- [ ] **Step 2: Add `signInWithFacebook`** using `FacebookAuthProvider`, `provider.addScope("email")`, `signInWithPopup(getFirebaseAuth(), provider)`, expose in context/memo. Add EN/ZH `auth.facebook` copy (`Continue with Facebook` / `使用 Facebook 继续`) and accessible inline Facebook icon mark. Conditionally render button when flag is `"1"`, using existing `run("facebook", signInWithFacebook)` and disabled while pending.
- [ ] **Step 3: Add production default flag `"0"` in `apphosting.yaml`**, document it in `.env.example`, and write `docs/facebook-integration-setup.md` with Meta app creation, Facebook Login valid OAuth redirect `https://localhands-70f5a.firebaseapp.com/__/auth/handler`, App Domains, data/privacy URLs, Live mode, Firebase console provider App ID/Secret, Authorized Domains, enabling flag, and testing/troubleshooting.
- [ ] **Step 4: Run typecheck/lint/unit/build and targeted auth/main E2E; commit Task 1.**

### Task 2: Default-on review sharing to Facebook Share Dialog

**Files:**
- Create: `src/lib/facebook-share.ts`, `tests/unit/facebook-share.test.ts`
- Modify: `src/app/dashboard/page.tsx`, `src/app/dashboard/dashboard-client.tsx`, `src/components/booker-bookings.tsx`, `src/components/review-form.tsx`
- Modify: `src/app/providers/[id]/page.tsx` (`id="reviews"`)
- Modify: `src/messages/en.ts`, `src/messages/zh.ts`, `src/app/globals.css`
- Modify: `tests/e2e/localhands.spec.ts`, `tests/e2e/helpers.ts` only if needed for second seeded booking
- Modify: `README.md`

**Interfaces:**
- `buildPublicReviewUrl(baseUrl: string, providerId: string, serviceId: string): string`
- `buildFacebookShareUrl(publicUrl: string): string` → `https://www.facebook.com/sharer/sharer.php?u=<encoded>`
- `ReviewForm` consumes `shareUrl: string`; `BookerBookings` receives `shareBaseUrl: string` from `SignedInDashboard`; `DashboardClient` receives `appBaseUrl: string` from dashboard server page. Server page uses `process.env.APP_BASE_URL ?? "http://localhost:3000"`.
- Message keys: `review.shareToFacebook`, `review.shareHint`, `review.shareOpening` at minimum.

- [ ] **Step 1: Write failing unit tests** for URL builder: encode query/hash/special chars, exactly round-trip `new URL(result).searchParams.get("u")`, Facebook endpoint path. Write E2E assertions: review checkbox default checked; intercept `https://www.facebook.com/sharer/**` in booker context; on submit wait for popup and assert popup URL `u` equals `${APP_URL}/providers/{uid}?service={cleaningServiceId}#reviews`; no PII/booking ID. Seed another past booking, uncheck checkbox, submit and assert successful review with no popup. Run unit/targeted E2E RED.
- [ ] **Step 2: Implement pure helpers + unit tests green.** Add `id="reviews"` to provider reviews section.
- [ ] **Step 3: Thread `APP_BASE_URL`/`shareUrl` through dashboard -> BookerBookings -> ReviewForm using the signatures above. In ReviewForm add default-true uncontrolled? controlled checkbox with unique id/name, label after input, hint via `aria-describedby`; default checked. Pre-open blank popup synchronously before API if checked; set `opener=null`; blank popup shows `t.review.shareOpening` via `textContent`. On API success and checked: navigate popup to `buildFacebookShareUrl(shareUrl)` or same-tab `window.location.assign` if popup blocked; on API failure close popup. Unchecked: do nothing. Add CSS for checkbox row/tap target (native `accent-color`, focus-visible, ≥44px row), EN/ZH copy and README.
- [ ] **Step 4: Run typecheck/lint/unit/build, full integration, full E2E; refresh any affected screenshots; commit.**
- [ ] **Step 5: Fresh-context whole-branch review; fix Critical/Important; merge to main/push; wait rollout; live smoke flag-off Facebook hidden and review UI unchanged; report deferred minors/rulings.**
