# Roadmap

## Delivered

| Phase | Scope | State |
|---|---|---|
| 0 | Monorepo scaffold | Done |
| 1 | `@homecollab/matching-engine`: paper Eqs. 1-11, Algorithm 1, baselines, explanations, plus headroom-aware Eq. 5 extension | Done and tested (53 tests) |
| 2 | PostgreSQL schema + SQL migration, Drizzle models, repository port with in-memory and PostgreSQL implementations, labeled synthetic seed | Written. In-memory side tested; PostgreSQL side **not executed** (`TEST_DATABASE_URL` unavailable) |
| 3 | Express API: auth, profiles, skills, availability, orders, recommendations, requests, accept/reject/cancel/complete, ratings, analytics | Done and tested (75 tests passed, 1 PostgreSQL repo test skipped; Express wiring verified via `start:memory` + E2E) |
| 4 | React + Vite + Tailwind web app: landing, auth, dashboard, profile, orders, recommendations with score breakdown, collaborations, analytics | Done (`npm run typecheck` and `npm run build` verified) |
| 5 | Integration: browser end-to-end tests, registration redirect fix, capacity scoring sync, security notes, demo data, setup/deployment docs | Done (3 Playwright Chromium E2E tests passing; PostgreSQL checks pending) |

## Next steps (in order)

1. With a PostgreSQL instance available: `npm run db:migrate`, `npm run db:seed`, and `TEST_DATABASE_URL=... npm test -w @homecollab/server` to verify `DrizzleRepo` and the SQL migration against live PostgreSQL. (`npm run typecheck`, `npm test`, `npm run build`, and `npm run e2e` against `start:memory` are already verified.)
2. **Evaluation harness** for the paper's own metrics: labeled test cases, Top-1 / Top-3, the three
   baselines already in the engine, repeated runs and statistical testing (the paper's historical 82% / 90% prototype results correspond to the original Eq. 5 formulation and have not been reproduced or re-evaluated with the headroom-aware extension).
3. Use the recommendation and request logs the app already stores to measure acceptance rate and
   distance on real collaborations (the Analytics page computes them).
4. Product hardening: e-mail verification and password reset, token revocation, admin tools,
   notifications, pagination, a scheduled clean-up of old runs.

## Later algorithm extensions (not started; behind a feature flag when built)

- Multi-partner order splitting (hub-and-spoke overhead, skyband candidate pool, integer allocation).
- Experimental alternatives kept separate from the paper's baseline: reference-interval normalization,
  lower-bound reliability filtering, proficiency-weighted skills.
- Weight sensitivity and ablation studies; adaptive weights.
