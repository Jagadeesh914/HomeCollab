import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadDotEnv, parseEnvFile } from "../src/env";

describe(".env loading", () => {
  it("parses comments, blanks, quotes and values containing '='", () => {
    const out = parseEnvFile(`# comment\n\nA=1\nB = "two words"\nC='x=y'\nDATABASE_URL=postgres://u:p@h:5432/db?sslmode=disable\nbad line\n`);
    assert.deepEqual(out, { A: "1", B: "two words", C: "x=y", DATABASE_URL: "postgres://u:p@h:5432/db?sslmode=disable" });
  });
  it("finds the nearest .env in parent folders and never overrides real variables", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "hc-env-"));
    fs.writeFileSync(path.join(root, ".env"), "FROM_FILE=yes\nEXISTING=file\n");
    const nested = path.join(root, "apps", "server");
    fs.mkdirSync(nested, { recursive: true });
    const env: NodeJS.ProcessEnv = { EXISTING: "real" };
    assert.equal(loadDotEnv(nested, env), path.join(root, ".env"));
    assert.equal(env["FROM_FILE"], "yes");
    assert.equal(env["EXISTING"], "real");
    fs.rmSync(root, { recursive: true });
  });
  it("returns null when there is no .env", () => {
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), "hc-noenv-"));
    assert.equal(loadDotEnv(empty, {}), null);
    fs.rmSync(empty, { recursive: true });
  });
});
