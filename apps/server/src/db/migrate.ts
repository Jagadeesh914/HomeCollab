import { loadDotEnv } from "../env";
loadDotEnv();
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import pg from "pg";

const MIGRATIONS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../migrations");

export const NO_TRANSACTION_DIRECTIVE = "-- migrate: no-transaction";

export interface PoolClientLike {
  query<T extends Record<string, unknown> = Record<string, unknown>>(
    sql: string,
    params?: unknown[],
  ): Promise<{ rows: T[] }>;
  release(): void;
}

export interface PoolLike {
  query<T extends Record<string, unknown> = Record<string, unknown>>(
    sql: string,
    params?: unknown[],
  ): Promise<{ rows: T[] }>;
  connect(): Promise<PoolClientLike>;
}

export interface MigrateOptions {
  log?: (msg: string) => void;
  migrationsDir?: string;
}

/** Returns true when a migration explicitly requests execution outside a transaction block. */
export function isNoTransactionMigration(sql: string): boolean {
  return /^\s*--\s*migrate:\s*no-transaction\b/im.test(sql);
}

/** Applies every migrations/*.sql file that has not run yet, in name order, transactionally unless `-- migrate: no-transaction` is set. */
export async function runMigrations(
  pool: PoolLike,
  logOrOptions: ((msg: string) => void) | MigrateOptions = console.log,
): Promise<string[]> {
  const opts = typeof logOrOptions === "function" ? { log: logOrOptions } : logOrOptions;
  const log = opts.log ?? console.log;
  const migrationsDir = opts.migrationsDir ?? MIGRATIONS_DIR;

  await pool.query(`CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
  const done = new Set((await pool.query<{ name: string }>("SELECT name FROM schema_migrations")).rows.map((r) => r.name));
  const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort();
  const applied: string[] = [];

  for (const file of files) {
    if (done.has(file)) continue;
    const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
    const noTransaction = isNoTransactionMigration(sql);
    const client = await pool.connect();

    if (noTransaction) {
      try {
        await client.query(sql);
        await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [file]);
        log(`applied ${file} (no-transaction)`);
        applied.push(file);
      } catch (err) {
        throw new Error(`Migration ${file} failed: ${(err as Error).message}`);
      } finally {
        client.release();
      }
      continue;
    }

    try {
      await client.query("BEGIN");
      await client.query(sql);
      await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [file]);
      await client.query("COMMIT");
      log(`applied ${file}`);
      applied.push(file);
    } catch (err) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // Ignore rollback failure so the original migration error surfaces cleanly.
      }
      throw new Error(`Migration ${file} failed: ${(err as Error).message}`);
    } finally {
      client.release();
    }
  }

  if (applied.length === 0) log("database is up to date");
  return applied;
}

// Run directly: `npm run db:migrate`
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const url = process.env["DATABASE_URL"];
  if (!url) {
    console.error("DATABASE_URL is not set. Copy .env.example to .env and edit it.");
    process.exit(1);
  }
  const pool = new pg.Pool({ connectionString: url });
  runMigrations(pool)
    .then(() => pool.end())
    .catch(async (err) => {
      console.error(err.message);
      await pool.end();
      process.exit(1);
    });
}
