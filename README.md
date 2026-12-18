# HomeCollab: AI-Based Collaboration Platform for Home Entrepreneurs

HomeCollab implements the method from our presented research paper *"AI-Based Collaboration
Platform for Home Entrepreneurs"*. When a home baker or cook gets more orders than they can make,
the platform removes everyone who cannot take the order (capacity, workload, hours, skills,
preparation time, distance) and ranks the rest with a deterministic weighted multi-factor
algorithm using the paper's six factor weights (not a trained machine-learning model):
Skill 30%, Capacity 25%, Location 15%, Availability 15%, Reliability 10%, Experience 5%.
Every recommendation shows how much each factor contributed.

You can register, verify your email, reset a forgotten password, set up your skills, capacity and weekly hours, log an excess order, get single-partner or multi-partner split collaborator recommendations, send and answer collaboration requests, rate each other, and see analytics.

> **Honest status.** Please read [Status and what has been tested](#status-and-what-has-been-tested)
> before relying on this. No experimental results from the paper have been reproduced, and some
> parts could not be executed where this code was written.

---

## 1. What you need

| Tool | Version | Check with |
|---|---|---|
| Node.js | 20.6 or newer (22 recommended) | `node -v` |
| npm | comes with Node | `npm -v` |
| Docker Desktop **or** PostgreSQL | Docker any recent; PostgreSQL 14+ | `docker -v` or `psql --version` |

No Docker or PostgreSQL? Use the [no-database demo](#4-try-it-without-a-database) instead.

## 2. Quick start (Docker for the database)

Open a terminal in the project folder (the one containing this README) and run:

```bash
# 1. Create your settings file
cp .env.example .env                      # Windows PowerShell: Copy-Item .env.example .env

# 2. Install everything
npm install

# 3. Start PostgreSQL in Docker (first run downloads the image)
npm run db:up

# 4. Create the tables
npm run db:migrate

# 5. Add clearly-labeled SYNTHETIC demo data
npm run db:seed

# 6. Start the API (port 4000) and the web app (port 5173)
npm run dev
```

Open **http://localhost:5173**.

Optional but recommended: put a random secret in `.env` so you stay signed in across restarts:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
# paste the output after JWT_SECRET= in .env
```

### Demo sign-ins (created by `npm run db:seed`)

Password for all synthetic accounts: **`Demo@12345`**

| Role | Email |
|---|---|
| Requester (has 3 demo orders) | `demo.requester@demo.homecollab.test` |
| Partner | `demo.partner@demo.homecollab.test` |
| Second partner | `demo.partner2@demo.homecollab.test` |

All seeded entrepreneurs are fictional, flagged `is_synthetic`, labeled "Demo data" in the app, and
use the reserved `.test` e-mail domain. They are **not** the paper's data.

## 3. Quick start (PostgreSQL without Docker)

Install PostgreSQL 14+, then create the user and database once:

```bash
psql -U postgres -c "CREATE USER homecollab WITH PASSWORD 'homecollab';"
psql -U postgres -c "CREATE DATABASE homecollab OWNER homecollab;"
```

Then follow steps 1, 2, 4, 5 and 6 above (skip `npm run db:up`). If you chose different names or a
different password, edit `DATABASE_URL` in `.env`.

## 4. Try it without a database

```bash
cp .env.example .env
npm install
npm run dev:memory
```

The API keeps everything in memory and seeds the same synthetic demo data at start-up. All changes
are lost when you stop it. Good for a quick look; use PostgreSQL for anything real.

## 5. Demo walkthrough (about 5 minutes)

1. Sign in as the demo requester. The dashboard shows three orders.
2. Open **Wedding cakes (100 cakes)**: demand 100, you can make 40, so 60 need a partner.
3. Click **Find collaborators**. Candidates that cannot take the order are filtered out; the rest are
   ranked. Expand **Why this match?** to see each factor's score, weight and contribution.
4. Click **Send request** on a partner. Sign out, sign in as `demo.partner@...`, open
   **Collaborations**, and **Accept**. (Accepting reserves the partner's capacity.)
5. Sign back in as the requester: **Mark as completed**, then rate the partner. Open **Analytics**
   to see acceptance rate and average distance computed from real records.
6. Open **Festival sweets rush**: demand is far too large, so the platform reports
   **No suitable collaborator available** and explains why, instead of forcing a poor match.

## 6. Everyday commands

| Command | What it does |
|---|---|
| `npm run dev` | API + web app with live reload (PostgreSQL) |
| `npm run dev:memory` | Same, but data in memory (no database needed) |
| `npm test` | Unit and API-level tests for every package |
| `npm run typecheck` | TypeScript checks |
| `npm run evaluate` | Run Top-1 / Top-3 synthetic benchmark evaluation (20 scenarios) |
| `npm run db:up` / `db:down` | Start / stop the Docker PostgreSQL |
| `npm run db:migrate` | Apply database migrations |
| `npm run db:seed` | Replace the synthetic demo data (your real accounts are untouched) |
| `npm run db:reset` | **Erase the whole database**, re-migrate, re-seed |
| `npm run build` | Build the web app into `apps/web/dist` |
| `npm start` | Production-style start (serves the built web app) |
| `npm run e2e` | Browser end-to-end tests (see below) |

### Run the end-to-end tests

```bash
npx playwright install chromium       # once
npm run build
npm run start:memory                  # terminal 1: serves API + built web app on :4000
npm run e2e                           # terminal 2
```

Restart the server before re-running if you want a pristine data set (the test creates its own
order each run, so repeat runs also work).

To run the database tests against PostgreSQL (use a throwaway database; it truncates tables):

```bash
TEST_DATABASE_URL=postgres://homecollab:homecollab@localhost:5432/homecollab npm test -w @homecollab/server
```
Windows PowerShell: `$env:TEST_DATABASE_URL="postgres://..."; npm test -w @homecollab/server`

## 7. Deploying

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). In short: build the web app, set `NODE_ENV=production`,
a strong `JWT_SECRET` and `ALLOWED_ORIGINS`, run `npm run db:migrate`, then `npm start` behind an
HTTPS reverse proxy with `TRUST_PROXY=true`. Do **not** run `db:seed` in production.

## 8. Project layout

```
packages/matching-engine   The paper's algorithm: pure TypeScript, no dependencies, fully unit-tested
packages/shared            API types shared by server and web
apps/server                Express API, services, PostgreSQL (Drizzle) and in-memory repositories, seed data
  migrations/              SQL schema (source of truth for constraints)
apps/web                   React + Vite + Tailwind CSS single-page app
e2e/                       Playwright browser tests
docs/                      Paper mapping, API, security, testing, deployment, roadmap
```

The matching engine is the only place scoring happens. The server loads data, converts it to the
engine's input, calls `matchCollaborators`, logs the run, and returns the result.

## 9. Documentation

- [docs/PAPER_MAPPING.md](docs/PAPER_MAPPING.md): paper equations to code, and every choice the paper leaves open
- Phase 4 UI/UX refinement: persisted notifications, `in_progress` collaboration timeline (`Start work`), 7-section dashboard, 6-section profile with completion % & location/privacy controls, matched/missing skills breakdown, analytics `completionRate`, and synthetic demo isolation.
- [docs/CAPACITY_SCORING_LIMITATION.md](docs/CAPACITY_SCORING_LIMITATION.md): the capacity-score limitation
- [docs/API.md](docs/API.md): REST endpoints
- [docs/SECURITY.md](docs/SECURITY.md): what is protected and what is not
- [docs/TESTING.md](docs/TESTING.md): exactly what was run and what was not
- [docs/ROADMAP.md](docs/ROADMAP.md): phases and future extensions

## 10. Troubleshooting

| Symptom | Fix |
|---|---|
| `DATABASE_URL is not set` | Create `.env` (`cp .env.example .env`) |
| `ECONNREFUSED 127.0.0.1:5432` | The database is not running: `npm run db:up` (wait ~10 s), or start PostgreSQL |
| `The database has no tables yet` | `npm run db:migrate` |
| Port 4000 or 5173 already in use | Change `PORT` in `.env` (and the proxy target in `apps/web/vite.config.ts`), or stop the other program |
| Signed out after each restart | Set a `JWT_SECRET` of 32+ characters in `.env` |
| Sign-in works but you bounce back to the login page | In production over plain http, set `COOKIE_SECURE=false`; behind a proxy set `TRUST_PROXY=true` |
| "Cross-origin request blocked" | Add the site's address to `ALLOWED_ORIGINS` |
| `npm install` fails on a version | The dependency versions were chosen without network access; adjust the version in the named `package.json` |

## Status and what has been tested

Full detail in [docs/TESTING.md](docs/TESTING.md). Summary:

**Executed and passing**
- Matching engine: 64 unit tests passed (0 failed; covers headroom-aware capacity scoring, multi-partner splitting, Top-1/Top-3 evaluation, feasibility rules, and ranking determinism).
- Server (in-memory without `TEST_DATABASE_URL`): 89 tests passed, 0 failed, 1 suite skipped (`DrizzleRepo` PostgreSQL contract — 12 tests — skipped when `TEST_DATABASE_URL` is unset; covers auth verification/reset, migration runner including `-- migrate: no-transaction`, multi-partner splitting, `in_progress` transitions, user-scoped notifications, synthetic isolation, concurrency locking, and HTTP routes).
- PostgreSQL integration (`TEST_DATABASE_URL` set): 101 server tests passed (89 core server/migration tests + 12 `DrizzleRepo` PostgreSQL contract tests), verified in the PostgreSQL-enabled environment after splitting `0002_ui_notifications_and_status.sql` (`-- migrate: no-transaction`) and `0003_notifications_and_status.sql`.
- Combined unit and integration tests: 153 passed (0 failed, 1 PostgreSQL suite skipped) without `TEST_DATABASE_URL`, or 165 passed with PostgreSQL integration enabled.
- TypeScript type checks (`npm run typecheck`): passed across all four workspaces (`@homecollab/matching-engine`, `@homecollab/shared`, `@homecollab/server`, `@homecollab/web`).
- Frontend production build (`npm run build`): passed (`vite build`).
- Browser end-to-end tests (`npm run e2e`): 5 Playwright Chromium journeys passed (0 failed) against a fresh Express + in-memory server (`npm run start:memory`), including notifications, `Start work` (`in_progress`), 6-section profile, demo isolation banner, and mobile layout with zero uncaught page errors or 5xx responses.
- Synthetic benchmark evaluation (`npm run evaluate`): 20 curated scenarios with independent domain ground truth (`proposed`: 20/20 = 100.0% Top-1, 100.0% Top-3; `skill-only`: 90.0% / 100.0%; `nearest`: 85.0% / 100.0%; `random-eligible`: 55.0% / 100.0%).
- Dependency audit ([docs/SECURITY.md](docs/SECURITY.md)): `npm audit --omit=dev` reports **0 vulnerabilities**; full `npm audit` reports **4 moderate** dev-only vulnerabilities (`drizzle-kit` → `@esbuild-kit/esm-loader` → `@esbuild-kit/core-utils` → `esbuild`).

**Environment note for PostgreSQL checks**
- When `TEST_DATABASE_URL` is unset, `DrizzleRepo` PostgreSQL tests skip automatically (`89` server tests run against `MemoryRepo`). To verify PostgreSQL locally against migrations `0000_init.sql`–`0003_notifications_and_status.sql`, run `TEST_DATABASE_URL=postgres://... npm test -w @homecollab/server`.

**Historical paper results vs. new benchmark results.** The paper's historical prototype figures (**Top-1: 82%**, **Top-3: 90%**) belong to the original Eq. 5 formulation and have not been reproduced or re-evaluated on the paper's prototype dataset. The `npm run evaluate` figures above are new measurements on a separate 20-scenario synthetic benchmark dataset. Acceptance rate, average distance and matching time are computed from real records in the Analytics page and show N/A until data exists.

**Notes and known scope limits**
- HomeCollab preserves the paper's six-factor weights and whole-excess feasibility rule (`C_i >= E`) for single-partner matching, extends Eq. 5 with headroom-aware capacity scoring ([details](docs/CAPACITY_SCORING_LIMITATION.md)), and supports multi-partner order splitting (`planOrderSplit`) when one partner cannot cover the entire excess.
- Email verification and password reset use SHA-256 hashed one-time tokens. Without `EMAIL_WEBHOOK_URL`, development/test mode logs links to the server console instead of sending external email.
- Distances are straight-line; times use a fixed UTC+05:30 offset.
