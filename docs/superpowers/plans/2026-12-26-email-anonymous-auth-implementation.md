# Email & Anonymous Authentication Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make production email/password sign-in and registration plus anonymous guest sign-in available in LocalHands, while blocking anonymous accounts from publishing services in UI and API.

**Architecture:** Extend the existing Firebase Auth client provider with email sign-in/sign-up and anonymous sign-in. Derive `AuthActor.isAnonymous` from the verified Firebase ID token and guard `PUT /api/provider/profile` with a non-anonymous helper. On anonymous publish attempts, render an explicit re-login gate on provider onboarding/dashboard, and let the sign-in page stop auto-redirecting anonymous users so they can re-authenticate.

**Tech Stack:** Firebase Auth Web SDK, Next.js client pages/components, Next route handlers, Zod/TypeScript, Vitest integration with Auth Emulator, Playwright E2E, existing i18n messages.

**Spec:** `docs/superpowers/specs/2026-12-26-email-anonymous-auth-design.md`

## Global Constraints

- Anonymous accounts may browse, book, view their own bookings, and review; only publishing a service is forbidden.
- Anonymous publishing must be blocked server-side: `PUT /api/provider/profile` → `403 RELOGIN_REQUIRED` before parsing/uploading/writing any data. UI-only hiding is insufficient.
- `AuthActor.isAnonymous` is derived from verified token `firebase.sign_in_provider === "anonymous"`. Non-anonymous email, Google, and existing users stay allowed to publish.
- Email sign-in uses `signInWithEmailAndPassword`; registration uses `createUserWithEmailAndPassword` with password minimum 6 characters and displayName set to email local part (fallback `Neighbour`).
- Anonymous sign-in uses Firebase `signInAnonymously`; guest button hidden when already anonymous.
- Anonymous sign-in page visit must not auto-redirect to `next`; non-anonymous signed-in users keep current redirect behavior. `next` still goes through `safeNextPath`.
- Re-login switches the Firebase session to the chosen Google/email account; no anonymous-account linking/migration.
- The old Emulator-only “Local test sign in” form and its `devTitle/devIntro/devSubmit/devError` copy are replaced by the production email form. Existing E2E helper uses the new IDs.
- Existing Google login, Apple hidden state, booking/review/photo/multi-service behavior, and API privacy rules remain unchanged.
- Commit on `feature/email-anonymous-auth`; merge/deploy only after fresh review passes.

## Review Focus

- Anonymous bearer token calling `PUT /api/provider/profile` directly must get 403 RELOGIN_REQUIRED and leave no provider document or uploaded photo; ordinary email/Google tokens must still publish.
- Anonymous account must still be able to book; server auth change must not accidentally turn anonymous into an unauthorized state for `requireUser` consumers.
- Re-login UX must not strand anonymous users in a redirect loop; sign-in page shows the relogin notice and all sign-in methods while anonymous, then redirects to `next` after a non-anonymous sign-in.
- Email registration and sign-in error paths (wrong password, existing email, weak password, invalid email) must show localized messages, and sign-up must set a sensible displayName.
- All publish-related entries (provider onboarding, header/home Offer links, dashboard provider tab) must show a re-login prompt for anonymous users; mobile header/login layout must not overflow.

---

### Task 1: Server-side anonymous identity and publish guard

**Files:**
- Modify: `web-app/src/lib/server/auth.ts`
- Modify: `web-app/src/app/api/provider/profile/route.ts`
- Modify: `web-app/tests/integration/helpers.ts` (add anonymous token helper)
- Create: `web-app/tests/integration/anonymous-auth.test.ts`

**Interfaces:**
- `AuthActor` adds required `isAnonymous: boolean`; `requireUser` sets it from verified `decoded.firebase?.sign_in_provider === "anonymous"` (missing claim ⇒ false).
- `requireNonAnonymousUser(request: Request): Promise<AuthActor>` calls `requireUser` and throws `ApiError("RELOGIN_REQUIRED", 403)` if `actor.isAnonymous`.
- `PUT /api/provider/profile` calls `requireNonAnonymousUser` instead of `requireUser`. `GET` may keep `requireUser` (anonymous has no profile and UI never calls it).
- `signInAnonymousTestUser(): Promise<TestUser>` in `tests/integration/helpers.ts` calls Auth emulator `accounts:signUp` with `{ returnSecureToken: true }` and returns uid/localId, email `""`, idToken, and auth headers (no JSON content-type leakage for multipart).

- [ ] **Step 1: Write failing integration tests** in `tests/integration/anonymous-auth.test.ts`:
  - Create anonymous token; call `PUT /api/provider/profile` with valid multipart profile + tiny PNG photo; expect 403 `{error:{code:"RELOGIN_REQUIRED"}}`; assert providers/{anonUid} does not exist and no storage files under `providers/{anonUid}/`.
  - Another signed-in email test user (`signUpTestUser`) calling the same PUT returns 200 (or at least not RELOGIN_REQUIRED) to prove only anonymous is blocked.
  - Anonymous calls `POST /api/bookings` JSON with valid seeded provider/date/contact fields and gets 201; then `GET /api/bookings?role=booker` as anonymous returns it. `GET /api/me` as anonymous returns 200 with `isProvider:false`.
- [ ] **Step 2: Run the new test file under emulators; confirm 403 test fails because anonymous is currently allowed.**
- [ ] **Step 3: Implement `AuthActor.isAnonymous` and `requireNonAnonymousUser`; switch only `PUT /api/provider/profile` to the guard. Add emulator anonymous helper.**
- [ ] **Step 4: Re-run anonymous + existing provider/booking integration tests; run typecheck/lint; commit Task 1.**

---

### Task 2: Auth provider and production sign-in UI

**Files:**
- Modify: `web-app/src/components/auth-provider.tsx`
- Rewrite: `web-app/src/app/sign-in/page.tsx`
- Modify: `web-app/src/messages/en.ts`, `web-app/src/messages/zh.ts`
- Modify: `web-app/src/app/globals.css`

**Interfaces:**
- `AuthContextValue` replaces `signInWithDevEmail` with:
  - `signInWithEmail(email: string, password: string): Promise<void>`
  - `signUpWithEmail(email: string, password: string): Promise<void>` (create user, `updateProfile` displayName local part/fallback `Neighbour`, update context user)
  - `signInAnonymously(): Promise<void>`
  Keep `getIdToken`, Google, Apple (hidden UI), signOutUser.
- Sign-in page form IDs: `#auth-email`, `#auth-password`; form class `auth-email-form`; mode state `"signin" | "signup"`; submit button accessible names from new messages; toggle button new messages. Remove all `NEXT_PUBLIC_USE_EMULATORS` dev-form conditional.
- Hidden existing test helper expectation updates in Task 3; Task 2 commits UI without breaking existing integration (E2E rerun in Task 3).

- [ ] **Step 1: Add new i18n keys to both locales** (shape identical; run `npm test -- tests/unit/i18n.test.ts` after implementation):
  - update `auth.intro` to mention Google, email, and guest.
  - add `auth.emailTitle`, `emailIntro`, `emailSubmit`, `signUpTitle`, `signUpIntro`, `signUpSubmit`, `toSignUp`, `toSignIn`, `anonymous`, `anonymousHint`, `anonymousError`, `reloginTitle` ("Sign in again to offer a service" / "请重新登录后发布服务"), `reloginBody`, `reloginCta`, `invalidCredentials`, `emailInUse`, `weakPassword`, `invalidEmail`, `tooManyAttempts`, `emailError`.
  - remove old `devTitle/devIntro/devSubmit/devError`.
  - add `nav.guest` ("Guest" / "访客").
- [ ] **Step 2: Implement AuthProvider methods** using Firebase `signInWithEmailAndPassword`, `createUserWithEmailAndPassword`, `updateProfile`, `signInAnonymously` (alias import to avoid name conflict); update `useMemo` dependency/value lists.
- [ ] **Step 3: Rewrite sign-in page**:
  - Google button stays top; then divider; email form section with mode heading/help, email/password fields, password show/hide toggle, submit.
  - Mode toggle switches sign-in/sign-up headings, autocomplete (`current-password` vs `new-password`), minLength 6 for sign-up, submit label and error mapping.
  - Error mapping in `run`/email handler: invalid credential/wrong-password/user-not-found/invalid-email login → invalidCredentials; email-already-in-use → emailInUse; weak-password → weakPassword; too-many-requests → tooManyAttempts; operation-not-allowed/configuration-not-found → providerNotEnabled; other email errors → emailError; anonymous failure → anonymousError. Keep Google popup-cancel and error behavior.
  - When `user.isAnonymous`: show relogin notice panel above methods and do not auto-redirect; still show Google/email forms. Hide anonymous button when current user is anonymous. Non-anonymous signed-in users keep redirect to `next`.
  - Add divider + “Continue as guest” button (`signInAnonymously`) with guest hint for signed-out users.
- [ ] **Step 4: Update CSS** for `.auth-email-form` (formerly `.auth-dev` styling), `.auth-relogin-panel`, `.auth-guest-button`, `.auth-anonymous-hint`, `.auth-mode-switch`; keep mobile no-overflow.
- [ ] **Step 5: Typecheck/lint and commit Task 2.**

---

### Task 3: Anonymous publish prompts, E2E, docs, verification and deploy

**Files:**
- Modify: `web-app/src/app/provider/onboarding/page.tsx`
- Modify: `web-app/src/app/dashboard/dashboard-client.tsx`
- Modify: `web-app/src/components/site-header.tsx`
- Modify: `web-app/src/components/provider-profile-form.tsx` (map `RELOGIN_REQUIRED` defensively)
- Modify: `web-app/tests/e2e/localhands.spec.ts` (helper selectors + new auth test)
- Modify: `web-app/README.md`, screenshots

**Interfaces:**
- Provider onboarding page: after `!user` gate and before `ProviderProfileLoader`, if `user.isAnonymous` render `page-heading` plus `sign-in-gate` panel with heading `t.auth.reloginTitle`, body `t.auth.reloginBody`, link `t.auth.reloginCta` → `/sign-in?next=/provider/onboarding`.
- `SignedInDashboard` gets `isAnonymous: boolean`; provider view branch order: anonymous → relogin prompt panel (same title/body/CTA to `/sign-in?next=/provider/onboarding`) → isProvider → ProviderBookings → empty offer CTA.
- SiteHeader `/provider/onboarding` link remains visible; account chip uses `t.nav.guest` when `user.isAnonymous`.
- Provider form catch on `RELOGIN_REQUIRED` sets message to relogin title/body (no new form path expected).
- E2E helper replaces `#dev-email/#dev-password` + `.auth-dev button[type=submit]` with `#auth-email/#auth-password` + `.auth-email-form button[type=submit]`.

- [ ] **Step 1: Implement anonymous prompts** in onboarding, dashboard provider branch, header guest label, defensive provider form message.
- [ ] **Step 2: Update E2E email login helper** selectors and all existing sign-in calls (Google tests still `.auth-provider-button` count1; ensure Apple hidden assertion unaffected).
- [ ] **Step 3: Add E2E test `email registration, anonymous guest limit, and re-login to publish`**:
  - reset state; new en-CA context; goto `/sign-in?next=/dashboard`; verify email form and guest button visible.
  - switch to sign-up mode; create `email.auth.e2e@example.com` with E2E_PASSWORD; wait `/dashboard`; header chip contains email local-part; maybe poll users doc by email/displayName.
  - sign out → home; goto `/sign-in?next=/dashboard`; click `Continue as guest`; wait `/dashboard`; header chip `Guest`.
  - click provider tab (regex `Requests for me`); expect heading `Sign in again to offer a service` and re-login link; click link → `/sign-in?...`; page must remain (not auto-redirect), email form visible, guest button count0, relogin heading visible.
  - sign in with created email/password; wait `/provider/onboarding`; expect `#provider-display-name` visible (form loads).
  - optionally navigate header Offer as anonymous first to ensure `/provider/onboarding` gate too.
  - mobile: login page at 390px has no horizontal overflow and email/guest buttons visible.
- [ ] **Step 4: Run full verification:** `npm --prefix web-app run typecheck`, `lint`, `test`, `build`; full Emulator integration (auth/firestore/storage); E2E all tests (auth/firestore/storage/functions, functions already built); functions tests unchanged.
- [ ] **Step 5: Refresh README/auth bullets/screenshots** for email + guest login and anonymous restriction; note Firebase console providers Email/Password and Anonymous required in production.
- [ ] **Step 6: Fresh-context whole-branch review**, address Critical/Important, commit, push feature and fast-forward main, wait App Hosting rollout `SUCCEEDED`, verify https://localhands.app live login page shows Google/email/guest (HTML may be client; check APIs/routes), update ledger/goal.
