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
    const prodLocal = loadConfig({ NODE_ENV: "production", JWT_SECRET: SECRET });
    assert.equal(prodLocal.secureCookies, true);
    assert.equal(prodLocal.cookieSameSite, "Lax");
    assert.equal(loadConfig({ NODE_ENV: "production", JWT_SECRET: SECRET, COOKIE_SECURE: "false" }).secureCookies, false);
  });
  it("defaults cookieSameSite to None for cross-site HTTPS origins in production and validates overrides", () => {
    const crossSite = loadConfig({
      NODE_ENV: "production",
      JWT_SECRET: SECRET,
      ALLOWED_ORIGINS: "https://homecollab-wheat.vercel.app/",
    });
    assert.deepEqual(crossSite.allowedOrigins, ["https://homecollab-wheat.vercel.app"]);
    assert.equal(crossSite.secureCookies, true);
    assert.equal(crossSite.cookieSameSite, "None");

    const forcedLax = loadConfig({
      NODE_ENV: "production",
      JWT_SECRET: SECRET,
      ALLOWED_ORIGINS: "https://homecollab-wheat.vercel.app",
      COOKIE_SAME_SITE: "lax",
    });
    assert.equal(forcedLax.cookieSameSite, "Lax");

    assert.throws(
      () => loadConfig({ NODE_ENV: "development", ALLOWED_ORIGINS: "https://homecollab-wheat.vercel.app", COOKIE_SAME_SITE: "none" }),
      /COOKIE_SAME_SITE=none/,
    );
    const insecureCrossSite = loadConfig({ NODE_ENV: "development", ALLOWED_ORIGINS: "https://homecollab-wheat.vercel.app" });
    assert.equal(insecureCrossSite.cookieSameSite, "Lax");
    assert.ok(insecureCrossSite.warnings.some((w) => w.includes("secureCookies is false")));
  });
  it("parses origins and rejects invalid values", () => {
    assert.deepEqual(loadConfig({ ALLOWED_ORIGINS: "https://a.test, https://b.test" }).allowedOrigins, ["https://a.test", "https://b.test"]);
    assert.throws(() => loadConfig({ PORT: "abc" }), /PORT/);
    assert.throws(() => loadConfig({ NODE_ENV: "staging" }), /NODE_ENV/);
  });
});
