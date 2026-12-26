# Booking Reschedule and Cancellation Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans task-by-task with TDD checkboxes.

**Goal:** Let bookers change a pending or confirmed future booking's date/period and cancel pending/confirmed bookings with confirmation, atomically swapping/releasing slot locks and emailing the provider each time.

**Architecture:** Extend booking action discriminated union and Firestore transaction in `bookings.ts`; add `noticeSeq` to booking documents for per-event email idempotency. Add UI inside the booker card reusing `BookingCalendar` with an `onTimeSelected` mode. Add Cloud Functions updated-trigger for provider reschedule/cancel emails and extend existing confirm email idempotency.

**Tech Stack:** Next.js 16/React, Zod, Firestore Admin transactions, Firebase Functions v2 Firestore triggers, Resend HTTP API, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-27-booking-reschedule-cancel-design.md`

## Global Constraints

- Only booking's bookerId may reschedule/cancel; only pending/confirmed and only before original period start.
- Reschedule atomically validates current provider/service availability and target slot/booker locks, swaps both locks, updates availabilitySnapshot; confirmed reschedule resets to pending and clears arrivalTime/confirmedAt.
- Cancel requires UI confirmation step, sets cancelled/cancelledAt, clears arrivalTime, deletes both locks.
- Email provider after every successful reschedule/cancel, locale provider; failures logged, never roll back booking.
- Every confirm/reschedule/cancel increments noticeSeq; idempotency key includes noticeSeq when present.
- No payments/penalties, no provider-initiated changes, no rescheduling past/completed/cancelled/declined bookings.

## Review Focus

- Concurrent reschedule conflict: another booking grabs target before transaction; must fail with no partial old-lock release/data change. Covered integration.
- Reschedule to same date/period: reject without lock deletion.
- Provider confirms after reset: sends a fresh confirmed email using new noticeSeq (not suppressed); confirmed fields from old slot cleared. Covered.
- Cancel pending and confirmed: cancellation UI confirmation first click sends no request; second click persists, emails, releases locks. Covered E2E/integration.
- Email duplicate/retry and unrelated update: only date/period or ->cancelled triggers provider update mail; noticeSeq gives unique key; confirmed transition still booker only. Covered functions tests/E2E.

### Task 1: Booking domain + transactional actions

**Files:** `src/lib/domain/validation.ts`, `src/lib/server/bookings.ts`, `tests/integration/booking-actions.test.ts`, `tests/integration/bookings.test.ts` as needed.

**Interfaces:** `BookingRecord.noticeSeq?`; `BookingView.canReschedule: boolean`; `BookingView.canCancel` extended; schema adds `{action:"reschedule", date:string, period:"morning"|"afternoon"}` strict. `transitionBooking` handles reschedule and broadened cancel; `listBookings` flags; `createBooking` initializes noticeSeq 1; confirm/cancel/reschedule increment it.

- [ ] **Step 1: Write failing integration tests** for pending/confirmed reschedule success (fields, locks, noticeSeq, arrival cleared), same-slot invalid, malformed new date/period, unauthorized, start boundary, target SLOT_TAKEN/BOOKER_BUSY preserving old booking/locks, cancel confirmed clears arrival/releases locks and increments noticeSeq; action flags for pending/confirmed vs after start.
- [ ] **Step 2: Run tests RED.**
- [ ] **Step 3: Implement schema + transactions/flags. Run targeted integration GREEN, then full integration.**
- [ ] **Step 4: Commit Task 1.**

### Task 2: Booker UI for change-time picker and confirmed cancel

**Files:** `src/components/booking-actions.tsx` (or new reschedule component), `src/components/booking-calendar.tsx`, `src/components/booker-bookings.tsx`, messages, CSS, E2E.

**Interfaces:** `BookingCalendar` optional `onTimeSelected?: (selection:{date:string;period:Period})=>void|Promise<void>` plus `actionLabel?`/`busy?`, preserving existing Link mode when absent. `BookingActions` booker branch renders change-time control and cancel confirmation states; `cancel`/`reschedule` PATCH requests; `onChanged` refresh.

- [ ] **Step 1: Extend E2E main flow with failing UI expectations:** confirmed future card has Change date/time and Cancel; click change opens calendar, select available new date/time, click Move booking; status returns Pending, new date/period visible, old slot available/new slot locked, outbox gets `booking-rescheduled`; provider reconfirms new slot; click Cancel remains confirmed until second confirmation click, then cancelled, outbox gets `booking-cancelled`, locks released. Add pending reschedule UI path if practical.
- [ ] **Step 2: Implement calendar optional callback mode, reschedule panel with accessible selected summary/error/disabled states, cancel two-step inline confirmation with Keep booking. Add EN/ZH copy and CSS.**
- [ ] **Step 3: Run E2E targeted RED→GREEN; typecheck/lint/unit/build. Commit Task 2.**

### Task 3: Provider update emails and idempotency

**Files:** `../functions/src/mail/templates.ts`, `../functions/src/mail/send.ts`, `../functions/src/index.ts`, `../functions/test/templates.test.ts`, `../functions/test/...` helpers; optionally new trigger-helper module + tests.

**Interfaces:** `MailKind += "booking-rescheduled" | "booking-cancelled"`; `MailBooking.noticeSeq?`; `OutboundMail.noticeSeq?`; builders `buildBookingRescheduledEmail({booking,previousDate,previousPeriod,wasConfirmed,providerEmail,providerLocale,baseUrl})`, `buildBookingCancelledEmail({booking,providerEmail,providerLocale,baseUrl})`; `shouldSendProviderUpdate(previous,next): "rescheduled"|"cancelled"|null`; `buildResendRequest` key includes noticeSeq when present; new `mailBookingProviderUpdate` onDocumentUpdated; confirm updates key with noticeSeq.

- [ ] **Step 1: Write failing functions unit tests** for bilingual rescheduled/cancelled content, old/new date+period, confirmed-reset note, escape HTML, provider recipient, no private contact beyond existing provider context, idempotency keys unique by noticeSeq for repeated reschedules/confirmations, update classification ignores unrelated edits, notification helpers. Run RED.
- [ ] **Step 2: Implement templates/helpers/send key/index trigger; functions lint/typecheck/build/test GREEN.**
- [ ] **Step 3: Commit functions work in its local directory (not inside web-app git); no Functions git repo assumed.**
- [ ] **Step 4: Deploy functions to project, verify list/config/logs.**

### Task 4: Final integration, review, deploy

- [ ] Full web unit/integration/E2E with functions emulator built, full functions tests; record counts/logs.
- [ ] Fresh whole-branch review. Fix Critical/Important with RED→GREEN; ledger minors/rulings.
- [ ] Merge main, push (App Hosting auto rollout), wait deployment; deploy functions first/after as appropriate; verify live sign-in/search public unaffected; test production write paths only with controlled accounts if available or report not executed.
- [ ] Final Chinese summary with actions, emails, verification, deferred minors/rulings.
