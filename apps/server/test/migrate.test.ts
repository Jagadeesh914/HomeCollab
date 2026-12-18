import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isNoTransactionMigration, runMigrations, type PoolClientLike, type PoolLike } from "../src/db/migrate";

interface QueryLog {
  sql: string;
  params?: unknown[];
}

function fakePool(opts: { alreadyDone?: string[]; failSqlContaining?: string } = {}) {
  const queries: QueryLog[] = [];
  const recorded = new Set<string>(opts.alreadyDone ?? []);
  let inTx = false;
  let released = 0;

  const exec = async <T extends Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[] }> => {
    const trimmed = sql.trim();
    queries.push({ sql: trimmed, params });

    if (trimmed === "SELECT name FROM schema_migrations") {
      return { rows: [...recorded].map((name) => ({ name })) as unknown as T[] };
    }
    if (trimmed === "BEGIN") {
      inTx = true;
      return { rows: [] };
    }
    if (trimmed === "COMMIT" || trimmed === "ROLLBACK") {
      inTx = false;
      return { rows: [] };
    }
    if (trimmed.startsWith("INSERT INTO schema_migrations")) {
      const name = String(params?.[0] ?? "");
      recorded.add(name);
      return { rows: [] };
    }
    if (opts.failSqlContaining && trimmed.includes(opts.failSqlContaining)) {
      throw new Error(`simulated SQL error (inTx=${inTx})`);
    }
    return { rows: [] };
  };

  const client: PoolClientLike = {
    query: exec,
    release: () => { released++; },
  };
  const pool: PoolLike = {
    query: exec,
    connect: async () => client,
  };
  return { pool, queries, recorded, getReleased: () => released };
}

function withTempDir(files: Record<string, string>): { dir: string; cleanup: () => void } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hc-migrate-"));
  for (const [name, body] of Object.entries(files)) {
    fs.writeFileSync(path.join(dir, name), body, "utf8");
  }
  return { dir, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

describe("database migrations", () => {
  it("detects explicit -- migrate: no-transaction directive safely", () => {
    assert.equal(isNoTransactionMigration("-- migrate: no-transaction\nALTER TYPE x ADD VALUE 'y';"), true);
    assert.equal(isNoTransactionMigration("   --  migrate:   no-transaction  \nSELECT 1;"), true);
    assert.equal(isNoTransactionMigration("-- normal comment\nCREATE TABLE a (id int);"), false);
  });

  it("runs transactional and non-transactional migrations in sorted order and skips applied ones", async () => {
    const tmp = withTempDir({
      "0000_init.sql": "CREATE TABLE t1 (id int);",
      "0001_enum.sql": "-- migrate: no-transaction\nALTER TYPE status ADD VALUE IF NOT EXISTS 'active';",
      "0002_use_enum.sql": "CREATE INDEX idx_t1 ON t1 (id);",
    });
    try {
      const { pool, queries, recorded, getReleased } = fakePool({ alreadyDone: ["0000_init.sql"] });
      const logs: string[] = [];
      const applied = await runMigrations(pool, { migrationsDir: tmp.dir, log: (m) => logs.push(m) });

      assert.deepEqual(applied, ["0001_enum.sql", "0002_use_enum.sql"]);
      assert.ok(recorded.has("0001_enum.sql"));
      assert.ok(recorded.has("0002_use_enum.sql"));
      assert.equal(getReleased(), 2);

      // Find exact sequence after SELECT schema_migrations:
      const seq = queries.slice(2).map((q) => q.sql);
      assert.deepEqual(seq, [
        "-- migrate: no-transaction\nALTER TYPE status ADD VALUE IF NOT EXISTS 'active';",
        "INSERT INTO schema_migrations (name) VALUES ($1)",
        "BEGIN",
        "CREATE INDEX idx_t1 ON t1 (id);",
        "INSERT INTO schema_migrations (name) VALUES ($1)",
        "COMMIT",
      ]);
      assert.ok(logs[0]?.includes("no-transaction"));
    } finally {
      tmp.cleanup();
    }
  });

  it("does not record failed non-transactional migrations and rolls back failed transactional ones", async () => {
    const tmpNoTx = withTempDir({
      "0002_enum.sql": "-- migrate: no-transaction\nFAIL_NO_TX;",
      "0003_next.sql": "SELECT 1;",
    });
    try {
      const mock = fakePool({ failSqlContaining: "FAIL_NO_TX" });
      await assert.rejects(() => runMigrations(mock.pool, { migrationsDir: tmpNoTx.dir, log: () => {} }), /Migration 0002_enum\.sql failed/);
      assert.equal(mock.recorded.has("0002_enum.sql"), false);
      assert.equal(mock.recorded.has("0003_next.sql"), false);
      assert.equal(mock.queries.some((q) => q.sql === "BEGIN" || q.sql === "ROLLBACK"), false);
      assert.equal(mock.getReleased(), 1);
    } finally {
      tmpNoTx.cleanup();
    }

    const tmpTx = withTempDir({
      "0003_bad.sql": "FAIL_TX;",
    });
    try {
      const mock = fakePool({ failSqlContaining: "FAIL_TX" });
      await assert.rejects(() => runMigrations(mock.pool, { migrationsDir: tmpTx.dir, log: () => {} }), /Migration 0003_bad\.sql failed/);
      assert.equal(mock.recorded.has("0003_bad.sql"), false);
      assert.deepEqual(
        mock.queries.slice(2).map((q) => q.sql),
        ["BEGIN", "FAIL_TX;", "ROLLBACK"],
      );
      assert.equal(mock.getReleased(), 1);
    } finally {
      tmpTx.cleanup();
    }
  });

  it("ships actual repo migrations cleanly split around the enum change", () => {
    const migrationsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../migrations");
    const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort();
    assert.deepEqual(files, [
      "0000_init.sql",
      "0001_core_enhancements.sql",
      "0002_ui_notifications_and_status.sql",
      "0003_notifications_and_status.sql",
    ]);

    const sql0002 = fs.readFileSync(path.join(migrationsDir, "0002_ui_notifications_and_status.sql"), "utf8");
    const sql0003 = fs.readFileSync(path.join(migrationsDir, "0003_notifications_and_status.sql"), "utf8");

    assert.equal(isNoTransactionMigration(sql0002), true);
    assert.match(sql0002, /ALTER TYPE request_status ADD VALUE IF NOT EXISTS 'in_progress' AFTER 'accepted';/);
    assert.equal(/CREATE TABLE|CREATE UNIQUE INDEX|ALTER TABLE/i.test(sql0002), false);

    assert.equal(isNoTransactionMigration(sql0003), false);
    assert.match(sql0003, /ADD COLUMN IF NOT EXISTS started_at timestamptz/);
    assert.match(sql0003, /uniq_active_request_per_partner/);
    assert.match(sql0003, /CREATE TABLE IF NOT EXISTS notifications/);
    assert.match(sql0003, /notifications_user_created_idx/);
    assert.match(sql0003, /uniq_notification_dedup/);
  });
});
