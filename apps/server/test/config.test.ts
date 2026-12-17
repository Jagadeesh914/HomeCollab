import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "../src/config";

const SECRET = "x".repeat(40);

describe("loadConfig", () => {
  it("uses safe development defaults and warns about a missing JWT secret", () => {
    const c = loadConfig({}, "/srv/apps/server");
    assert.equal(c.port, 4000);
    assert.equal(c.secureCookies, false);
    assert.deepEqual(c.allowedOrigins, ["http://localhost:5173"]);
    assert.equal(c.warnings.length, 1);
    assert.ok(c.jwtSecret.length >= 32);
    assert.equal(c.webDist, "/srv/apps/web/dist");
  });
  it("refuses to start in production without a strong JWT secret", () => {
    assert.throws(() => loadConfig({ NODE_ENV: "production" }), /JWT_SECRET/);
    assert.throws(() => loadConfig({ NODE_ENV: "production", JWT_SECRET: "short" }), /JWT_SECRET/);
  });
  it("production enables secure cookies by default and honours overrides", () => {
    assert.equal(loadConfig({ NODE_ENV: "production", JWT_SECRET: SECRET }).secureCookies, true);
    assert.equal(loadConfig({ NODE_ENV: "production", JWT_SECRET: SECRET, COOKIE_SECURE: "false" }).secureCookies, false);
  });
  it("parses origins and rejects invalid values", () => {
    assert.deepEqual(loadConfig({ ALLOWED_ORIGINS: "https://a.test, https://b.test" }).allowedOrigins, ["https://a.test", "https://b.test"]);
    assert.throws(() => loadConfig({ PORT: "abc" }), /PORT/);
    assert.throws(() => loadConfig({ NODE_ENV: "staging" }), /NODE_ENV/);
  });
});
