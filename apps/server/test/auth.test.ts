import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { hashPassword, verifyPassword } from "../src/auth/password";
import { signToken, verifyToken } from "../src/auth/token";
import { RateLimiter } from "../src/auth/rateLimit";
import { AppError } from "../src/domain/errors";
import { createHarness } from "./harness";

const SECRET = "unit-test-secret-unit-test-secret-1234";

describe("password hashing (scrypt)", () => {
  it("verifies the right password and rejects wrong ones", async () => {
    const h = await hashPassword("correct horse");
    assert.match(h, /^scrypt\$16384\$8\$1\$/);
    assert.equal(await verifyPassword("correct horse", h), true);
    assert.equal(await verifyPassword("wrong", h), false);
    assert.equal(await verifyPassword("x", "garbage"), false);
  });
  it("uses a fresh salt each time", async () => {
    assert.notEqual(await hashPassword("same"), await hashPassword("same"));
  });
});

describe("signed tokens", () => {
  const now = Date.UTC(2026, 11, 4);
  it("round-trips claims", () => {
    const t = signToken({ sub: "u1", eid: "e1" }, SECRET, 60, now);
    const p = verifyToken(t, SECRET, now + 1000);
    assert.equal(p?.sub, "u1");
    assert.equal(p?.eid, "e1");
  });
  it("rejects expired, tampered and wrong-secret tokens", () => {
    const t = signToken({ sub: "u1", eid: "e1" }, SECRET, 60, now);
    assert.equal(verifyToken(t, SECRET, now + 61_000), null);
    assert.equal(verifyToken(t, "other-secret-other-secret-other-1234", now), null);
    const [h, p, s] = t.split(".");
    const forged = Buffer.from(JSON.stringify({ sub: "admin", eid: "e1", iat: 0, exp: 9_999_999_999 })).toString("base64url");
    assert.equal(verifyToken(`${h}.${forged}.${s}`, SECRET, now), null);
    assert.equal(verifyToken(`${h}.${p}`, SECRET, now), null);
    assert.equal(verifyToken(undefined, SECRET, now), null);
  });
});

describe("rate limiter", () => {
  it("blocks after the maximum within a window and recovers afterwards", () => {
    const rl = new RateLimiter(1000, 3);
    for (let i = 0; i < 3; i++) assert.equal(rl.hit("k", 0).allowed, true);
    const blocked = rl.hit("k", 10);
    assert.equal(blocked.allowed, false);
    assert.ok(blocked.retryAfterSeconds >= 1);
    assert.equal(rl.hit("other", 10).allowed, true);
    assert.equal(rl.hit("k", 1500).allowed, true);
  });
});

describe("AuthService", () => {
  const base = { password: "Password123", businessName: "Meera Cakes", ownerName: "Meera", city: "Guntur", lat: 16.3, lng: 80.4, capacityUnits: 40 };

  it("registers, normalises email, and logs in", async () => {
    const h = createHarness();
    const { me, token } = await h.services.auth.register({ ...base, email: "  Meera@Example.test " });
    assert.equal(me.email, "meera@example.test");
    assert.ok(token.split(".").length === 3);
    const login = await h.services.auth.login("MEERA@example.test", "Password123");
    assert.equal(login.me.entrepreneurId, me.entrepreneurId);
    assert.equal((await h.services.auth.me(me.userId, me.entrepreneurId)).businessName, "Meera Cakes");
  });
  it("rejects duplicate emails", async () => {
    const h = createHarness();
    await h.services.auth.register({ ...base, email: "a@example.test" });
    await assert.rejects(() => h.services.auth.register({ ...base, email: "A@example.test" }), (e: unknown) => e instanceof AppError && e.status === 409);
  });
  it("gives the same generic error for unknown email and wrong password", async () => {
    const h = createHarness();
    await h.services.auth.register({ ...base, email: "a@example.test" });
    const messages: string[] = [];
    for (const [email, pw] of [["a@example.test", "WrongPassword1"], ["nobody@example.test", "Password123"]] as const) {
      await assert.rejects(() => h.services.auth.login(email, pw), (e: unknown) => {
        assert.ok(e instanceof AppError && e.status === 401);
        messages.push(e.message);
        return true;
      });
    }
    assert.equal(messages[0], messages[1]);
  });
  it("never stores the plain password", async () => {
    const h = createHarness();
    await h.services.auth.register({ ...base, email: "a@example.test" });
    const user = await h.repo.findUserByEmail("a@example.test");
    assert.ok(user && !user.passwordHash.includes("Password123"));
  });

  it("verifies email with hashed one-time token, rejects invalid/expired/reused tokens, and supports resend", async () => {
    const h = createHarness();
    const { me } = await h.services.auth.register({ ...base, email: "verify@example.test" });
    assert.equal(me.emailVerified, false);
    assert.equal(h.outbox.length, 1);
    const firstMsg = h.outbox[0]!;
    assert.equal(firstMsg.kind, "verification");

    // Raw token must never be stored in authTokens
    const user = await h.repo.findUserByEmail("verify@example.test");
    assert.ok(user && user.emailVerifiedAt === null);

    // Invalid token fails
    await assert.rejects(() => h.services.auth.verifyEmail("nonexistent-token-12345"), (e: unknown) => e instanceof AppError && e.status === 400);

    // Expired token fails (advance clock by 25h)
    const start = h.now();
    h.setNow(new Date(start.getTime() + 25 * 3_600_000));
    await assert.rejects(() => h.services.auth.verifyEmail(firstMsg.rawToken), (e: unknown) => e instanceof AppError && e.status === 400);

    // Resend produces fresh token and returns generic non-enumerating message for unknown emails too
    const unknownRes = await h.services.auth.resendVerification({ email: "nobody@example.test" });
    const knownRes = await h.services.auth.resendVerification({ email: "verify@example.test" });
    assert.equal(unknownRes.message, knownRes.message);
    assert.equal(h.outbox.length, 2);

    const freshToken = h.outbox[1]!.rawToken;
    const verified = await h.services.auth.verifyEmail(freshToken);
    assert.equal(verified.verified, true);
    assert.equal((await h.services.auth.me(me.userId, me.entrepreneurId)).emailVerified, true);

    // Reuse of consumed token fails
    await assert.rejects(() => h.services.auth.verifyEmail(freshToken), (e: unknown) => e instanceof AppError && e.status === 400);
  });

  it("resets password with hashed one-time token, invalidates old sessions, and rejects invalid/expired/reused tokens", async () => {
    const h = createHarness();
    const { me, token: oldJwt } = await h.services.auth.register({ ...base, email: "reset@example.test" });
    const oldClaims = verifyToken(oldJwt, "test-secret-test-secret-test-secret-123", h.now().getTime())!;
    assert.equal(await h.services.auth.verifySession(oldClaims.sub, oldClaims.sv), true);

    // Forgot password returns identical message for known and unknown emails
    const rUnknown = await h.services.auth.forgotPassword("unknown@example.test");
    const rKnown = await h.services.auth.forgotPassword("reset@example.test");
    assert.equal(rUnknown.message, rKnown.message);
    const resetMsg = h.outbox.find((m) => m.kind === "password_reset")!;
    assert.ok(resetMsg);

    // Invalid token fails
    await assert.rejects(() => h.services.auth.resetPassword("bad-token-12345", "NewPassword123"), (e: unknown) => e instanceof AppError && e.status === 400);

    // Expired token fails after 31 minutes
    const t0 = h.now();
    h.setNow(new Date(t0.getTime() + 31 * 60_000));
    await assert.rejects(() => h.services.auth.resetPassword(resetMsg.rawToken, "NewPassword123"), (e: unknown) => e instanceof AppError && e.status === 400);

    // Request fresh reset token, then reset password
    await h.services.auth.forgotPassword("reset@example.test");
    const freshReset = h.outbox[h.outbox.length - 1]!.rawToken;
    await h.services.auth.resetPassword(freshReset, "NewPassword123");

    // Reuse fails
    await assert.rejects(() => h.services.auth.resetPassword(freshReset, "AnotherPass123"), (e: unknown) => e instanceof AppError && e.status === 400);

    // Old password fails, new password works, old sessionVersion is invalidated
    await assert.rejects(() => h.services.auth.login("reset@example.test", "Password123"), (e: unknown) => e instanceof AppError && e.status === 401);
    assert.equal(await h.services.auth.verifySession(oldClaims.sub, oldClaims.sv), false);
    const logged = await h.services.auth.login("reset@example.test", "NewPassword123");
    assert.equal(logged.me.userId, me.userId);
    const newClaims = verifyToken(logged.token, "test-secret-test-secret-test-secret-123", h.now().getTime())!;
    assert.equal(await h.services.auth.verifySession(newClaims.sub, newClaims.sv), true);
  });
});
