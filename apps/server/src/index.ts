import { loadDotEnv } from "./env";
loadDotEnv();
import { loadConfig } from "./config";
import { createApi } from "./app";
import { createExpressApp } from "./http/expressAdapter";
import { MemoryRepo } from "./domain/memoryRepo";
import type { Repo } from "./domain/repo";
import { DEMO_ACCOUNTS, DEMO_PASSWORD, seedSyntheticData } from "./seed/synthetic";

async function main() {
  const config = loadConfig();
  const memory = process.argv.includes("--memory");
  for (const w of config.warnings) console.warn(`[config] ${w}`);

  let repo: Repo;
  let shutdown: () => Promise<void> = async () => { };

  if (memory) {
    const mem = new MemoryRepo();
    const summary = await seedSyntheticData(mem, { now: new Date() });
    repo = mem;
    console.log(`[memory mode] data lives in RAM and is lost on restart. Seeded ${summary.entrepreneurs} SYNTHETIC entrepreneurs.`);
    console.log(`[memory mode] demo sign-in: ${DEMO_ACCOUNTS.requester} / ${DEMO_PASSWORD}`);
  } else {
    if (!config.databaseUrl) throw new Error("DATABASE_URL is not set. Copy .env.example to .env, or run with --memory for a no-database demo.");
    // Imported lazily so memory mode does not need a database driver at all.
    const { createDb } = await import("./db/client");
    const { DrizzleRepo } = await import("./db/drizzleRepo");
    const { db, pool } = createDb(config.databaseUrl);
    await pool.query("SELECT 1"); // fail fast if the database is unreachable
    const migrated = await pool.query("SELECT to_regclass('public.users') AS t");
    if (!migrated.rows[0]?.t) throw new Error("The database has no tables yet. Run: npm run db:migrate");
    repo = new DrizzleRepo(db);
    shutdown = () => pool.end();
  }

  const { dispatch } = createApi(repo, config);
  const app = createExpressApp({
    dispatch,
    webDist: config.webDist,
    trustProxy: config.trustProxy,
    allowedOrigins: config.allowedOrigins,
  });
  const server = app.listen(config.port, () => {
    console.log(`HomeCollab API listening on http://localhost:${config.port}  (${config.nodeEnv}${memory ? ", in-memory" : ""})`);
  });

  const stop = () => {
    server.close(() => void shutdown().finally(() => process.exit(0)));
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
