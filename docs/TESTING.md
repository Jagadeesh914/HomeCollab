# Testing: what was run, and what was not

This file lists facts only. "Executed" means it was run in the environment where this code was
written (Node 22, no network access, no PostgreSQL, no Express/Drizzle/Vite installed).

## Executed and passing

| Area | Command | Result |
|---|---|---|
| Matching engine unit tests | `npm test -w @homecollab/matching-engine` | 52 tests, 52 pass |
| Server tests | `npm test -w @homecollab/server` | 74 tests, 74 pass |
| Browser end-to-end (Playwright + Chromium) | `npm run e2e` against a verification server | 3 journeys, 3 pass |

**Server tests** cover: weekly-availability expansion (including IST day roll-over), password hashing,
signed tokens, rate limiting, registration/login, profiles, skills, availability validation, order
creation and the excess formula, the engine integration (ranking, filtering, logging, no-collaborator
result), the full collaboration life cycle (send, accept with capacity reservation, reject, cancel,
withdraw, complete, rate), authorization (other users' data returns 404/403), analytics (Eqs. 14-16
from real records), HTTP behaviour (cookies, validation errors, CSRF origin check, 404/405, generic
500, rate limit), `.env` parsing, configuration, the synthetic seed data (deterministic, idempotent,
labeled, demo walkthrough works), and the shared repository contract run against the in-memory
repository.

**Mutation check (engine):** four deliberately introduced bugs (capacity cap, workload filter removed,
ascending sort, changed weight) each made tests fail.

**End-to-end journeys:** (1) visitors are redirected to sign-in; (2) bad registration shows field errors,
good registration creates an account and shows the profile-incomplete banner; (3) requester creates an
order, finds collaborators, sends a request; partner accepts; requester completes and rates; analytics
shows an acceptance rate.

**Important caveat about those end-to-end runs:** they ran against a *verification server*: the real
API logic (dispatcher, services, matching engine, seed data) with the **in-memory** repository,
behind a plain Node `http` server, with the web app bundled by esbuild and styled by the Tailwind v4
compiler. They did **not** run through Express, PostgreSQL, or Vite.

**Type checking executed:** engine, shared, and the server files that do not import Express, Drizzle or
`pg`; the web app against stand-in React typings (real `@types/react` were not available).

**Visual review:** the main pages were rendered in Chromium at desktop (1280 px) and phone (390 px)
widths. Landing, dashboard, recommendations (with score breakdown), profile and the mobile
recommendations screen were inspected by eye; the other pages were rendered without script errors but
not individually inspected. The only console errors seen were the expected ones: Google Fonts could
not be fetched offline, an unauthenticated `/api/auth/me` returning 401 before sign-in, and a 404 for
"no recommendations yet" (handled by the UI).

## Written but NOT executed

| Item | Why it matters | How to check |
|---|---|---|
| Express wiring (`apps/server/src/http/expressAdapter.ts`) | Only its two pure helper functions were tested | `npm run dev:memory`, then click through; `npm run e2e` |
| PostgreSQL repository (`src/db/drizzleRepo.ts`), Drizzle schema, client | Written against the Drizzle 0.36 API from memory | `TEST_DATABASE_URL=... npm test -w @homecollab/server` runs the same contract tests as for the in-memory repository |
| SQL migration `0000_init.sql` and the migration runner | Never applied to a real PostgreSQL | `npm run db:migrate` |
| Seed CLI against PostgreSQL | | `npm run db:seed` |
| Vite production build, `npm run build` | The browser tests used an esbuild bundle instead | `npm run build` |
| Docker Compose file | | `npm run db:up` |
| `npm install` with the pinned versions | Versions were chosen without registry access | `npm install` |
| Server type-check of the Express/Drizzle files | Their type packages were not installed | `npm run typecheck` |

If any of these fail on your machine, the failure message is the first thing to fix; the logic they
wrap is covered by the tests above.

## What is deliberately not tested

- **Performance at scale.** The only timing figure is the per-run engine time the app records and shows
  on screen; no load test was run.
- **The paper's reported results.** Top-1 / Top-3 accuracy figures from the paper have not been
  reproduced, and no evaluation harness exists yet (see ROADMAP).
- **Accessibility audit and cross-browser testing.** Only Chromium was used.
