# Search-to-Provider Service Focus Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When arriving from search, show the selected service immediately and fold all other services behind a closed disclosure.

**Architecture:** Server-rendered provider detail page decides `searchFocused` from valid `service` plus `origin` query. Reuse the existing service-card markup in either the full picker (direct entry) or an "other services" `<details>` after the hero (search-focused entry). No API/data change.

**Tech Stack:** Next.js server component, React JSX, existing messages/CSS, Playwright E2E.

**Spec:** `docs/superpowers/specs/2026-12-26-search-provider-service-focus-design.md`

## Global Constraints

- Only search arrivals (`origin` + `service`) use focused mode; direct provider links and links without origin keep full service list and Selected marker.
- Hero is first service content in focused mode; other services default hidden in native `<details>` after hero and before availability.
- Disclosure lists only non-selected services and preserves `service` + `origin` links for switching.
- No server/API/data changes. Keep all existing multi-service/photo/booking behavior.
- E2E updates assert collapsed-by-default, expandable other-service card (title/description/photo), collapse before continuing, and direct provider URL still shows all cards.
- Run typecheck, lint, unit, build, integration, E2E; fresh review; merge/deploy.

### Task 1: Focused search arrival UI + E2E + deploy

**Files:** `web-app/src/app/providers/[id]/page.tsx`, `web-app/src/messages/en.ts`, `zh.ts`, `web-app/src/app/globals.css`, `web-app/tests/e2e/localhands.spec.ts`, `web-app/README.md`

**Interfaces:** `searchFocused = Boolean(origin) && Boolean(requestedService)`; `otherServices = provider.services.filter(s => s.serviceId !== selected.serviceId)`; `providerDetail.otherServices` message with `{count}`; `.provider-more-services` details summary.

- [ ] **Step 1: Add failing E2E assertions first** in main journey after result click: top-level `.provider-services` absent; `.provider-more-services` visible and closed; its `.service-picker-card` not visible before summary click; after click Garden rescue/description/photo card visible; collapse again. Also assert direct `/providers/{uid}` on mobile still shows `.provider-services .service-picker-card` count2.
- [ ] **Step 2: Run targeted E2E to confirm RED waiting for `.provider-more-services` before implementation.** (Or rely on previous UI assertions failing; record evidence.)
- [ ] **Step 3: Add `providerDetail.otherServices` EN/ZH copy; refactor service-card markup into reusable renderer; implement focused branch with `<details>` after hero; add CSS for summary/list/mobile.**
- [ ] **Step 4: Typecheck/lint/unit/build, full integration, full E2E; update README feature note; commit.**
- [ ] **Step 5: Fresh-context whole-branch review; fix Critical/Important; push main; wait rollout; live smoke; complete ledger.**
