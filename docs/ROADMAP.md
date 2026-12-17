# Roadmap

## Delivered

| Phase | Scope | State |
|---|---|---|
| 0 | Monorepo scaffold | Done |
| 1 | `@homecollab/matching-engine`: paper Eqs. 1-11, Algorithm 1, baselines, explanations | Done and tested (52 tests) |
| 2 | PostgreSQL schema + SQL migration, Drizzle models, repository port with in-memory and PostgreSQL implementations, labeled synthetic seed | Written. In-memory side tested; PostgreSQL side **not executed** |
| 3 | Express API: auth, profiles, skills, availability, orders, recommendations, requests, accept/reject/cancel/complete, ratings, analytics | Logic and HTTP behaviour tested (74 tests); Express wiring **not executed** |
| 4 | React + Vite + Tailwind web app: landing, auth, dashboard, profile, orders, recommendations with score breakdown, collaborations, analytics | Built and exercised in a browser (esbuild + Tailwind compile); Vite build **not executed** |
| 5 | Integration: browser end-to-end tests, security review notes, demo data, setup/deployment docs | Done within the limits listed in TESTING.md |

## Next steps (in order)

1. On a machine with network access: `npm install`, `npm run typecheck`, `npm test`, `npm run db:migrate`,
   `npm run db:seed`, `TEST_DATABASE_URL=... npm test -w @homecollab/server`, `npm run build`, `npm run e2e`.
   Fix whatever the first real run reveals, and commit `package-lock.json`.
2. **Evaluation harness** for the paper's own metrics: labeled test cases, Top-1 / Top-3, the three
   baselines already in the engine, repeated runs and statistical testing. Results only from real runs.
3. Use the recommendation and request logs the app already stores to measure acceptance rate and
   distance on real collaborations (the Analytics page computes them).
4. Product hardening: e-mail verification and password reset, token revocation, admin tools,
   notifications, pagination, a scheduled clean-up of old runs.

## Later algorithm extensions (not started; behind a feature flag when built)

- Multi-partner order splitting (hub-and-spoke overhead, skyband candidate pool, integer allocation).
- Experimental alternatives kept separate from the paper's method: reference-interval normalization,
  lower-bound reliability filtering, headroom-aware capacity scoring (see
  `CAPACITY_SCORING_LIMITATION.md`), proficiency-weighted skills.
- Weight sensitivity and ablation studies; adaptive weights.
