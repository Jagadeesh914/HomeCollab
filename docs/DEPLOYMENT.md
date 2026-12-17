# Deployment

The app deploys as **one Node process** (API + built web app) plus PostgreSQL. These steps are
generic; they have not been run on any specific hosting platform.

## 1. Requirements
Node 20.6+, PostgreSQL 14+, an HTTPS reverse proxy (Caddy, nginx, or your platform's router).

## 2. Configure
Create `.env` (or set real environment variables on the host):

```
NODE_ENV=production
PORT=4000
DATABASE_URL=postgres://USER:PASSWORD@HOST:5432/DBNAME
JWT_SECRET=<32+ random characters>
ALLOWED_ORIGINS=https://your-domain.example
TRUST_PROXY=true
```
Use a database user with only the privileges the app needs, and require TLS to the database if it is remote
(`?sslmode=require` in `DATABASE_URL`).

## 3. Build and migrate
```bash
npm install            # first time. Commit the generated package-lock.json, then use `npm ci` afterwards
npm run build          # builds apps/web/dist
npm run db:migrate     # creates / updates tables (safe to re-run)
```
Do **not** run `db:seed` or `db:reset` in production.

## 4. Run
```bash
npm start              # serves /api and the built web app on PORT
```
Run it under a process manager (systemd, pm2, your platform's service runner) so it restarts on failure.

## 5. HTTPS reverse proxy (Caddy example)
```
your-domain.example {
  reverse_proxy localhost:4000
}
```
Caddy obtains certificates automatically. With nginx, forward `Host`, `X-Forwarded-For` and `X-Forwarded-Proto`.

## 6. Checklist
- [ ] `JWT_SECRET` is random and not committed
- [ ] `ALLOWED_ORIGINS` lists exactly your public address
- [ ] HTTPS in front, `TRUST_PROXY=true`
- [ ] Database backups configured
- [ ] No demo accounts exist (`SELECT email FROM users WHERE email LIKE '%@demo.homecollab.test'` returns nothing)
- [ ] Read docs/SECURITY.md "Not in place"

## 7. Upgrading
Pull the new code, `npm ci` (or `npm install`), `npm run build`, `npm run db:migrate`, restart. Migrations are plain SQL
files in `apps/server/migrations/` applied in name order and recorded in the `schema_migrations` table.
