# Testing: what was run, and what was not

This file lists verified test facts. Unit/API checks ran against Node.js with `MemoryRepo` (when `TEST_DATABASE_URL` is unset) and against PostgreSQL with `DrizzleRepo` (when `TEST_DATABASE_URL` is configured). Browser checks ran against a fresh Express + Vite production build server (`npm run start:memory`) using Playwright Chromium.

## Executed and passing

| Area | Command | Result |
|---|---|---|
| Matching engine unit tests | `npm test -w @homecollab/matching-engine` | 64 tests, 64 pass, 0 fail |
| Server tests (in-memory only) | `npm test -w @homecollab/server` (`TEST_DATABASE_URL` unset) | 89 tests, 89 pass, 0 fail, 1 suite skipped (`DrizzleRepo` PostgreSQL contract, 12 tests) |
| Server + PostgreSQL integration tests | `TEST_DATABASE_URL=... npm test -w @homecollab/server` | **101 passed, 0 failed** (89 core server/migration tests + 12 `DrizzleRepo` PostgreSQL contract tests) |
| Combined unit/integration tests | `npm test` | 153 pass, 0 fail, 1 PostgreSQL suite skipped (165 pass total with `TEST_DATABASE_URL` enabled) |
| TypeScript type checks | `npm run typecheck` | Passed across all 4 workspaces (`matching-engine`, `shared`, `server`, `web`) |
| Frontend production build | `npm run build` | Passed (`vite build`) |
| Synthetic benchmark evaluation | `npm run evaluate` | 20 scenarios evaluated (`proposed`: 100.0% Top-1 / 100.0% Top-3; `skill-only`: 90.0% / 100.0%; `nearest`: 85.0% / 100.0%; `random-eligible`: 55.0% / 100.0%) |
| Browser end-to-end (Playwright + Chromium) | `npm run e2e` against fresh `npm run start:memory` | **5 journeys, 5 pass, 0 fail** (verified against fresh port-4001 server) |

**Matching engine tests** cover: paper weights and config validation, all six factor functions (including the headroom-aware `capacityScore` extension), feasibility constraints, deterministic ranking and tie-breaking, capacity-driven ranking differences when other factors are equal, explanations (partial-coverage flag vs. full coverage), multi-partner splitting (`planOrderSplit` across 1–3 partners, partial allocation, exclusion, reassignment), Top-1/Top-3 evaluation (`evaluateScenarios`, zero-scenario and invalid-dataset handling, ties, no-match), baselines, and behavioral scenarios S1–S7.

**Server tests** cover: weekly-availability expansion (including IST day roll-over), password hashing,
signed tokens, rate limiting, registration/login, email verification and password reset (hashed one-time tokens, expiry, reuse prevention, session invalidation via `sessionVersion`, non-enumerating responses), database migrations (`migrate.ts` `-- migrate: no-transaction` support, ordering `0000`–`0003`, rollback/skip behavior), profiles, skills, availability validation, order
creation and the excess formula, the engine integration (capacity headroom ranking, score breakdown consistency, enriched matched/missing skills, synthetic demo candidate isolation, filtering, logging, no-collaborator result), multi-partner splitting, rejection/reassignment, concurrent accept protection, the full collaboration life cycle (send, accept with capacity reservation, `start` transition to `in_progress`, reject, cancel,
withdraw, complete, rate), user-scoped notifications (creation, dedup, unread counts, mark read / read-all, ownership enforcement), authorization (other users' data returns 404/403), analytics (Eqs. 14-16 and `completionRate`
from real records), HTTP behaviour (cookies, validation errors, CSRF origin check, 404/405, generic
500, rate limit), `.env` parsing, configuration, the synthetic seed data (deterministic, idempotent,
labeled, demo walkthrough works), and the shared repository contract run against both `MemoryRepo` and (when `TEST_DATABASE_URL` is configured) `DrizzleRepo`.

**End-to-end journeys (Express + built Vite bundle on fresh `start:memory` server):** (1) visitors are redirected to sign-in; (2) invalid registration shows field errors, valid registration redirects directly to `/app/profile` with loaded profile info, unverified email banner/resend, and persistent session across reload, and duplicate registration shows a conflict error; (3) requester creates an order, finds collaborators with headroom-aware capacity scores in the breakdown, sends a request; partner accepts; requester completes and rates; analytics shows an acceptance rate; (4) multi-partner order splitting dispatches split allocations, and `/forgot-password` + `/verify-email` pages handle requests and invalid tokens cleanly; (5) demo workspace banner, 7-section dashboard, 6-section profile with completion % and separated location/privacy settings, notification drawer & async load + `markAllRead`, `Start work` (`in_progress`) lifecycle transition, analytics `Completion rate` on mobile viewport (`390x844`), and zero uncaught page errors or 5xx responses.

## PostgreSQL & environment notes

| Item | Status & notes | How to run locally |
|---|---|---|
| PostgreSQL repository (`src/db/drizzleRepo.ts`), Drizzle schema, client | 12 `DrizzleRepo` contract tests pass when `TEST_DATABASE_URL` is set (101 total server tests passed); skipped automatically when `TEST_DATABASE_URL` is unset (89 server tests run against `MemoryRepo`). | `TEST_DATABASE_URL=... npm test -w @homecollab/server` |
| SQL migrations `0000_init.sql`, `0001_core_enhancements.sql`, `0002_ui_notifications_and_status.sql`, `0003_notifications_and_status.sql` | `0002` runs with `-- migrate: no-transaction` so `'in_progress'` is committed to `request_status` before `0003` references it in `uniq_active_request_per_partner`. | `npm run db:migrate` |
| Seed CLI / Docker Compose | Synthetic `.test` seed command (`npm run db:seed`) and PostgreSQL Compose service (`npm run db:up`). | `npm run db:up && npm run db:migrate && npm run db:seed` |

## What is deliberately not tested

- **Performance at scale.** The only timing figure is the per-run engine time the app records and shows
  on screen; no load test was run.
- **The paper's reported prototype results.** The paper's historical **Top-1 (82%)** and **Top-3 (90%)** figures correspond to the original Eq. 5 formulation and have **not** been reproduced or re-evaluated on the original paper prototype cases. The `npm run evaluate` benchmark uses a separate 20-scenario synthetic dataset.
- **Accessibility audit and cross-browser testing.** Only Chromium was used.
