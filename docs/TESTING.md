# Testing: what was run, and what was not

This file lists verified test facts. Current checks ran against Node.js with the in-memory repository (`MemoryRepo`), Vite production build, Express (`npm run start:memory`), and Playwright Chromium. PostgreSQL integration tests remain unverified because `TEST_DATABASE_URL` was unavailable.

## Executed and passing

| Area | Command | Result |
|---|---|---|
| Matching engine unit tests | `npm test -w @homecollab/matching-engine` | 53 tests, 53 pass, 0 fail |
| Server tests | `npm test -w @homecollab/server` | 75 tests, 75 pass, 0 fail, 1 skipped (`DrizzleRepo` PostgreSQL contract) |
| Combined unit/integration tests | `npm test` | 128 pass, 0 fail, 1 skipped |
| TypeScript type checks | `npm run typecheck` | Passed across all 4 workspaces (`matching-engine`, `shared`, `server`, `web`) |
| Frontend production build | `npm run build` | Passed (`vite build`) |
| Browser end-to-end (Playwright + Chromium) | `npm run e2e` against `npm run start:memory` | 3 journeys, 3 pass, 0 fail (Express with in-memory repository) |

**Matching engine tests** cover: paper weights and config validation, all six factor functions (including the headroom-aware `capacityScore` extension), feasibility constraints, deterministic ranking and tie-breaking, capacity-driven ranking differences when other factors are equal, explanations (partial-coverage flag vs. full coverage), baselines, and behavioral scenarios S1–S7.

**Server tests** cover: weekly-availability expansion (including IST day roll-over), password hashing,
signed tokens, rate limiting, registration/login, profiles, skills, availability validation, order
creation and the excess formula, the engine integration (capacity headroom ranking, score breakdown consistency, filtering, logging, no-collaborator result), the full collaboration life cycle (send, accept with capacity reservation, reject, cancel,
withdraw, complete, rate), authorization (other users' data returns 404/403), analytics (Eqs. 14-16
from real records), HTTP behaviour (cookies, validation errors, CSRF origin check, 404/405, generic
500, rate limit), `.env` parsing, configuration, the synthetic seed data (deterministic, idempotent,
labeled, demo walkthrough works), and the shared repository contract run against the in-memory
repository.

**End-to-end journeys (Express + built Vite bundle):** (1) visitors are redirected to sign-in; (2) invalid registration shows field errors, valid registration redirects directly to `/app/profile` with loaded profile info and persistent session across reload, and duplicate registration shows a conflict error; (3) requester creates an order, finds collaborators with headroom-aware capacity scores in the breakdown, sends a request; partner accepts; requester completes and rates; analytics shows an acceptance rate.

## Written but NOT executed (PostgreSQL unavailable)

| Item | Why it matters | How to check |
|---|---|---|
| PostgreSQL repository (`src/db/drizzleRepo.ts`), Drizzle schema, client | `TEST_DATABASE_URL` was unavailable, so the `DrizzleRepo (PostgreSQL)` contract test was skipped | `TEST_DATABASE_URL=... npm test -w @homecollab/server` runs the same contract tests as for `MemoryRepo` |
| SQL migration `0000_init.sql` and the migration runner | Not applied to a live PostgreSQL instance in this environment | `npm run db:migrate` |
| Seed CLI against PostgreSQL | Not run against live PostgreSQL | `npm run db:seed` |
| Docker Compose file | Not started in this environment | `npm run db:up` |

## What is deliberately not tested

- **Performance at scale.** The only timing figure is the per-run engine time the app records and shows
  on screen; no load test was run.
- **The paper's reported prototype results.** The paper's historical **Top-1 (82%)** and **Top-3 (90%)** figures correspond to the original Eq. 5 formulation and have **not** been reproduced or re-evaluated with the updated headroom-aware capacity implementation; no evaluation harness exists yet (see ROADMAP).
- **Accessibility audit and cross-browser testing.** Only Chromium was used.
