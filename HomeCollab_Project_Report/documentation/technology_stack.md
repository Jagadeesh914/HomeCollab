# HomeCollab – Verified Technology Stack

Derived directly from `package.json`, workspace `package.json` files, `tsconfig.base.json`, `docker-compose.yml`, and source files.

| Layer | Exact Technology / Package | Version (Manifest) | Verification Source |
|---|---|---|---|
| **Runtime** | Node.js (ESM workspaces) | `>=20.6` (verified running `v26.15.0`) | `package.json`, terminal |
| **Language** | TypeScript (strict mode) | `^5.6.0` | `package.json`, `tsconfig.base.json` |
| **Frontend UI Library** | React + ReactDOM | `^18.3.1` | `apps/web/package.json` |
| **Frontend Build & Dev Server** | Vite | `^6.4.6` | `apps/web/package.json` |
| **Frontend Styling** | Tailwind CSS (`@tailwindcss/vite`) | `^4.0.0` | `apps/web/package.json`, `apps/web/src/index.css` |
| **Backend HTTP Framework** | Express | `^4.21.2` | `apps/server/package.json`, `apps/server/src/http/express.ts` |
| **Input & Env Validation** | Zod (`.strict()` DTO schemas) | `^4.6.7` | `apps/server/package.json`, `apps/server/src/http/schemas.ts`, `config.ts` |
| **Database** | PostgreSQL (Docker service `postgres:16-alpine`) + in-memory `MemoryRepo` fallback | `16-alpine` (`pg` `^8.13.1`) | `docker-compose.yml`, `apps/server/package.json` |
| **ORM & Schema Migration** | Drizzle ORM (`drizzle-orm`) + custom SQL runner `src/db/migrate.ts` (`drizzle-kit` dev-only) | `^0.45.4` (`drizzle-kit` `^0.31.11`) | `apps/server/package.json`, `apps/server/src/db/{schema,drizzleRepo,migrate}.ts` |
| **Cryptography & Sessions** | Node built-in `node:crypto` (`scrypt`, `randomBytes`, `timingSafeEqual`, `createHash`, HMAC-SHA256) | Built-in Node API | `apps/server/src/auth/{password,token}.ts` |
| **Matching & Analytics Logic** | Deterministic 6-factor weighted multi-criteria engine (`@homecollab/matching-engine`) — **not** Python/TensorFlow/PyTorch | Workspace `0.1.0` | `packages/matching-engine/src/*.ts` |
| **Testing & TypeScript Runner** | Node built-in `node:test` + `tsx` + Playwright Chromium | `tsx ^4.19.0`, `playwright ^1.49.0` | `package.json`, `apps/*/package.json`, `e2e/journey.e2e.ts` |

### Technologies Explicitly NOT Present
HomeCollab does **not** use Python, Flask, Django, TensorFlow, PyTorch, Keras, MongoDB, SQLite, Prisma, or third-party external LLM APIs at runtime.
