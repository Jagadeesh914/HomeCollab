# HomeCollab – Verification & Environment Notes

## 1. Execution Categories (Strictly Distinguished)

### A. Newly Executed & Verified in Current Session
1. **TypeScript Type Check (`npm run typecheck`):** Passed across all 4 workspaces (`@homecollab/matching-engine`, `@homecollab/shared`, `@homecollab/server`, `@homecollab/web`).
2. **Matching Engine Unit Tests (`npm test -w @homecollab/matching-engine`):** 64 passed, 0 failed across 11 suites.
3. **Server Tests — In-Memory Mode (`npm test -w @homecollab/server`):** 89 passed, 0 failed across 19 suites (including 4 new migration-runner unit tests in `apps/server/test/migrate.test.ts`); 1 suite (`DrizzleRepo (PostgreSQL)`, 12 contract tests) skipped cleanly because `TEST_DATABASE_URL` is unset in `.env`.
4. **Synthetic Benchmark Evaluation (`npm run evaluate`):** 20 curated synthetic scenarios evaluated (`proposed`: 20/20 = 100.0% Top-1 / 100.0% Top-3; `skill-only`: 18/20 = 90.0% / 100.0%; `nearest`: 17/20 = 85.0% / 100.0%; `random-eligible`: 11/20 = 55.0% / 100.0%).
5. **Playwright Chromium E2E (`BASE_URL=http://localhost:4001 npm run e2e` against `PORT=4001 npm run start:memory`):** 5/5 journeys passed against a fresh server (covering auth redirects, registration redirect to `/app/profile` + duplicate validation, single-partner full workflow, multi-partner order split + forgot/verify pages, and notifications + `Start work` `in_progress` + 6-section profile + demo banner + mobile `390x844` layout with 0 uncaught page errors or 5xx responses).
6. **Dependency Audit (`npm audit --omit=dev` & `npm audit`):** Production dependencies have 0 known vulnerabilities (`npm audit --omit=dev`); full tree has 4 moderate dev-only vulnerabilities (`drizzle-kit@0.31.11 -> @esbuild-kit/esm-loader -> @esbuild-kit/core-utils -> esbuild <=0.24.2`).

### B. Previously Verified Results (Not Re-Executed in This Shell)
- **PostgreSQL Integration Suite (`TEST_DATABASE_URL=... npm test -w @homecollab/server`):** 101 passed (89 core/migration tests + 12 `DrizzleRepo` PostgreSQL contract tests), verified previously by the project owner after splitting `0002_ui_notifications_and_status.sql` (`-- migrate: no-transaction`) and `0003_notifications_and_status.sql`. Not re-run here because `TEST_DATABASE_URL` is not configured in `.env`.
- **Pre-Phase-4 Historical Baseline (from prior report text):** Server earlier recorded 124/124 or 126/147 combined tests before Phase 4 additions (`in_progress`, notifications, migration tests).
- **Research Paper Prototype Results (Table 5):** Historical 82% Top-1 / 90% Top-3 figures correspond to the original Eq. 5 prototype and have **not** been reproduced.

### C. Known Environment Limitations
- `TEST_DATABASE_URL` is unset in this shell, so PostgreSQL contract tests (`12` cases) skip cleanly while `MemoryRepo` executes.
- A stale pre-existing server process bound to port `4000` (without Phase 4 `/api/notifications` routes) caused `EADDRINUSE` on default `:4000` and failed 2/5 E2E journeys against `:4000`; fresh-server E2E verification ran cleanly on `PORT=4001`.
- Email sending uses console dev-mailer links when `EMAIL_WEBHOOK_URL` is not configured.
- Production frontend bundle (`apps/web/dist`) was built cleanly prior to the documentation/migration/E2E-test tasks and left untouched (per requirement not to rebuild).
