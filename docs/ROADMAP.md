# Roadmap

## Delivered

| Phase | Scope | State |
|---|---|---|
| 0 | Monorepo scaffold | Done |
| 1 | `@homecollab/matching-engine`: paper Eqs. 1-11, Algorithm 1, baselines, explanations, headroom-aware Eq. 5 extension, multi-partner order splitting (`splitting.ts`), and Top-1/Top-3 benchmark evaluation (`evaluation.ts`, `benchmark.ts`) | Done and tested (64 tests) |
| 2 | PostgreSQL schema + SQL migrations (`0000_init.sql`, `0001_core_enhancements.sql`, `0002_ui_notifications_and_status.sql`, `0003_notifications_and_status.sql`), runner supporting `-- migrate: no-transaction`, Drizzle models, repository port (`MemoryRepo` & `DrizzleRepo`), labeled synthetic seed | Done. `MemoryRepo` tested (89 server tests); PostgreSQL integration (`DrizzleRepo`, 101 server tests total) passed with `TEST_DATABASE_URL` set |
| 3 | Express API: auth (verification, reset, session versioning), profiles, skills, availability, orders, recommendations, multi-partner allocations/reassignment, collaborations (`accepted` -> `in_progress` -> `completed`), persisted notifications, demo isolation (`isSynthetic`), ratings, analytics | Done and tested (89 in-memory tests / 101 PostgreSQL integration tests; Express wiring verified via `start:memory` + E2E) |
| 4 | React + Vite + Tailwind web app (Phase 4 UI/UX refinement): 7-section dashboard, 6-section profile with completion % and separated location/privacy controls, matched/missing skill & headroom recommendation cards, 5-step collaboration progress timeline with `Start work`, notification drawer & unread count, demo workspace isolation banner, analytics `completionRate` + benchmark distinction | Done (`npm run typecheck`, `npm run build`, and 5 Playwright E2E journeys verified) |
| 5 | Integration & security audit: browser end-to-end tests, registration redirect fix, capacity scoring sync, security audit notes (`0` prod / `4` moderate dev-only), docs synchronization | Done (5 Playwright Chromium E2E tests passing on fresh server; 101 PostgreSQL integration tests passed with `TEST_DATABASE_URL` set) |

## Next steps (in order)

1. For local PostgreSQL verification when `TEST_DATABASE_URL` is configured: `npm run db:migrate`, `npm run db:seed`, and `TEST_DATABASE_URL=... npm test -w @homecollab/server` (verifies migrations `0000`–`0003` and all 101 server/PostgreSQL integration tests).
2. Expand the independent benchmark evaluation (`npm run evaluate`) to larger real-world or independently collected datasets once available (the paper's historical 82% / 90% prototype results correspond to the original Eq. 5 formulation and have not been reproduced or re-evaluated here).
3. Use the recommendation and request logs the app already stores to measure acceptance rate and distance on real collaborations (the Analytics page computes them).
4. Future hardening: external SMTP/provider integration in production (`EMAIL_WEBHOOK_URL`), admin tools, cross-browser & formal accessibility audits, pagination, scheduled clean-up of old runs/expired tokens.

## Later algorithm extensions (not started; behind a feature flag when built)

- Experimental alternatives kept separate from the paper's baseline: reference-interval normalization,
  lower-bound reliability filtering, proficiency-weighted skills.
- Weight sensitivity and ablation studies; adaptive weights.
