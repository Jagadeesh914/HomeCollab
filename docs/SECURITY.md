# Security notes

## In place
- **Passwords**: scrypt (N=16384, r=8, p=1) with a random salt per password; constant-time comparison; one hash verification even for unknown e-mails so timing does not reveal which e-mails exist; generic "Invalid email or password" message.
- **Sessions**: HS256-signed token in an `HttpOnly`, `SameSite=Lax` cookie (`Secure` in production). Secret from `JWT_SECRET` (the server refuses to start in production without a 32+ character one).
- **CSRF**: `SameSite=Lax` plus an `Origin` check on every state-changing request (allowed: `ALLOWED_ORIGINS` or the same host).
- **Authorization**: every query is scoped to the caller. Orders of other users return 404 (not 403) so ids cannot be probed; a collaboration is visible only to its two parties; accept/reject only by the invited partner; complete only by the requester.
- **Validation**: every request body is validated with Zod (`.strict()`, so unknown fields such as `isSynthetic` are rejected); ids must be UUIDs; lengths and numeric ranges are bounded; JSON bodies are limited to 100 KB.
- **Database integrity**: CHECK constraints, foreign keys with cascading deletes, and partial unique indexes (one live request per partner per order, one accepted collaboration per order, one rating per rater) enforced by PostgreSQL itself. Accept/cancel/complete run in a transaction with a row lock on the partner.
- **Privacy**: other users only ever see a business name, city, approximate distance and reliability. Exact coordinates, e-mail and addresses are never returned to them.
- **Errors**: unexpected errors return a generic 500 message; details go to the server log only.
- **Rate limiting**: sign-in and sign-up are limited per IP (20/minute).
- **Headers**: `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Cache-Control: no-store`, and a restrictive CSP on API responses.

## Not in place (known gaps)
- No e-mail verification, password reset, multi-factor authentication or account deletion.
- Tokens are valid until they expire (7 days by default); there is no server-side revocation list. Logging out clears the cookie only.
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
- **Development-only limitation (`drizzle-kit@0.31.11`)**: `drizzle-kit` (optional dev dependency used only for `drizzle-kit studio`; database migrations use `apps/server/src/db/migrate.ts`) transitively depends on `@esbuild-kit/esm-loader` → `@esbuild-kit/core-utils` → `esbuild@0.18.20` (GHSA-67mh-4wv8-2f99, moderate). Because `0.31.11` is the latest stable `drizzle-kit` release and newer versions removing `@esbuild-kit` are `1.0.0-rc.*` pre-releases requiring `drizzle-orm@1.0.0-rc.*`, `drizzle-kit@^0.31.11` is intentionally retained without forcing an incompatible `esbuild` override.
