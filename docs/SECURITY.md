# Security notes

## In place
- **Passwords**: scrypt (N=16384, r=8, p=1) with a random salt per password; constant-time comparison; one hash verification even for unknown e-mails so timing does not reveal which e-mails exist; generic "Invalid email or password" message.
- **Sessions & revocation on password reset**: HS256-signed token in an `HttpOnly`, `SameSite=Lax` cookie (`Secure` in production) carrying `sessionVersion`. Resetting a password increments `users.session_version`, immediately invalidating all previously issued session cookies. Secret from `JWT_SECRET` (the server refuses to start in production without a 32+ character one).
- **Email verification & password reset**: Cryptographically random 256-bit tokens stored as SHA-256 hashes in `auth_tokens`, expiring (24h for verification, 30m for password reset), and consumed atomically for one-time use. Resend-verification and forgot-password endpoints return generic non-enumerating responses.
- **CSRF**: `SameSite=Lax` plus an `Origin` check on every state-changing request (allowed: `ALLOWED_ORIGINS` or the same host).
- **Authorization**: every query is scoped to the caller. Orders and notifications of other users return 404 (not 403) so ids cannot be probed; a collaboration is visible only to its two parties; accept/reject/`start` (`in_progress`) only by the invited partner; complete only by the requester.
- **Demo isolation**: synthetic demo accounts (`isSynthetic`) are isolated from real user accounts in candidate recommendation queries (`listCandidateBundles({ isSynthetic })`) and clearly badged in the UI.
- **Validation**: every request body is validated with Zod (`.strict()`, so unknown fields such as `isSynthetic` are rejected); ids must be UUIDs; lengths and numeric ranges are bounded; JSON bodies are limited to 100 KB.
- **Database integrity & concurrency**: CHECK constraints, foreign keys with cascading deletes, and partial unique indexes (one active/completed allocation — including `in_progress` — per partner per order, one rating per rater, notification deduplication) enforced by PostgreSQL itself. Split dispatch, accept, cancel, and complete run inside transactions with row-level locks on both order and partner (and an async transaction mutex in `MemoryRepo`), preventing over-allocation beyond `excessUnits` or partner capacity.
- **Privacy**: other users only ever see a business name, city, approximate distance and reliability. Exact coordinates, e-mail and addresses are never returned to them. Device location lookup is strictly opt-in on user click (never automatic) and rounded for privacy.
- **Errors**: unexpected errors return a generic 500 message; details go to the server log only.
- **Rate limiting**: sign-in, sign-up, verify-email, resend-verification, forgot-password, and reset-password are limited per IP (20/minute).
- **Headers**: `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Cache-Control: no-store`, and a restrictive CSP on API responses.

## Not in place (known gaps)
- No multi-factor authentication or self-service account deletion; when `EMAIL_WEBHOOK_URL` is unset in production, verification/reset emails are not delivered externally (dev/test logs links locally).
- Routine sign-out clears the browser cookie only (no per-token revocation list for routine logout, though password reset revokes all active sessions via `sessionVersion`).
- The rate limiter is in memory, so it is per process; run behind a proxy that also rate-limits if you scale out.
- No CSP / security headers for the static web files; add them at your reverse proxy.
- Ratings are not independently verified beyond "only parties to a completed collaboration, once each".
- Capacity, skills and experience are self-declared and unverified.
- Straight-line distance can be wrong for real travel; locations are stored with city-level or device-level precision chosen by the user.
- This has not had an independent security review or penetration test.

## Demo data
`npm run db:seed` creates accounts with a publicly documented password. **Never seed demo data into a production database.** The seed command refuses to run when `NODE_ENV=production`.

## Dependency audit notes
- **Production dependencies (`npm audit --omit=dev`)**: 0 vulnerabilities (`drizzle-orm@^0.45.4` addresses GHSA-gpj5-g38j-94v9; `zod@^4.6.7` addresses GHSA-mrhx-c7xc-m3w5).
- **Full dependency tree (`npm audit`)**: 4 moderate vulnerabilities (the complete dependency tree is not vulnerability-free).
- **Development-only finding (`drizzle-kit@0.31.11`)**: All 4 moderate findings originate in the development-only dependency chain `drizzle-kit` → `@esbuild-kit/esm-loader` → `@esbuild-kit/core-utils` → `esbuild` (`<=0.24.2`, GHSA-67mh-4wv8-2f99). Database migrations use `apps/server/src/db/migrate.ts`, and `drizzle-kit` is an optional dev tool only.
- **Remediation policy**: `npm audit fix --force` suggests a forced downgrade to `drizzle-kit@0.18.1`, which is a breaking change. Do not apply that downgrade or run `npm audit fix --force`, and do not force an incompatible `esbuild` override (`@esbuild-kit/core-utils` requires `esbuild ~0.18.20`). `drizzle-kit@^0.31.11` is intentionally retained until a non-breaking stable release removes `@esbuild-kit`.
