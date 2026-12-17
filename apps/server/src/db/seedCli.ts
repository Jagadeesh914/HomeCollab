import { loadDotEnv } from "../env";
loadDotEnv();
import pg from "pg";
import { createDb } from "./client";
import { DrizzleRepo } from "./drizzleRepo";
import { runMigrations } from "./migrate";
import { DEMO_ACCOUNTS, DEMO_PASSWORD, seedSyntheticData } from "../seed/synthetic";

/**
 *   npm run db:seed    replaces the synthetic demo data (your real accounts are untouched)
 *   npm run db:reset   DROPS EVERYTHING in the public schema, re-migrates, then seeds
 */
async function main() {
  const url = process.env["DATABASE_URL"];
  if (!url) throw new Error("DATABASE_URL is not set. Copy .env.example to .env and edit it.");
  const reset = process.argv.includes("--reset");
  if (process.env["NODE_ENV"] === "production" && !process.argv.includes("--force")) {
    throw new Error("Refusing to seed demo data in production. Pass --force if you really mean it.");
  }
  const { db, pool } = createDb(url);
  try {
    if (reset) {
      await (pool as pg.Pool).query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
      console.log("schema reset");
    }
    await runMigrations(pool as pg.Pool);
    const summary = await seedSyntheticData(new DrizzleRepo(db), { now: new Date() });
    console.log(`Seeded ${summary.entrepreneurs} SYNTHETIC entrepreneurs, ${summary.completedCollaborations} past collaborations, ${summary.ratings} ratings, ${summary.demoOrders} demo orders.`);
    console.log("Demo sign-ins (password for all: %s):", DEMO_PASSWORD);
    for (const [role, email] of Object.entries(DEMO_ACCOUNTS)) console.log(`  ${role.padEnd(9)} ${email}`);
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
