import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createDispatcher } from "../src/http/dispatch";
import type { SameSite } from "../src/http/cookies";
import { buildRoutes } from "../src/http/routes";
import type { ApiRequest, Route } from "../src/http/types";
import { createHarness, WINDOW, SKILLS, GUNTUR } from "./harness";

const ORIGIN = "http://localhost:5173";

function makeApi(
  extraRoutes: Route[] = [],
  opts: { secureCookies?: boolean; cookieSameSite?: SameSite; allowedOrigins?: string[]; authAttemptsPerMinute?: number } = {},
) {
  const h = createHarness();
  const dispatch = createDispatcher({
    routes: [...buildRoutes(h.services), ...extraRoutes],
    jwtSecret: "test-secret-test-secret-test-secret-123",
    tokenTtlSeconds: 3600,
    clock: h.now,
    allowedOrigins: opts.allowedOrigins ?? [ORIGIN],
    secureCookies: opts.secureCookies ?? false,
    cookieSameSite: opts.cookieSameSite,
    authAttemptsPerMinute: opts.authAttemptsPerMinute,
    verifySession: (claims) => h.services.auth.verifySession(claims.sub, claims.sv),
    logError: () => {},
  });
  return { h, dispatch };
}

/** A tiny browser: keeps cookies between requests. */
class Browser {
  cookie = "";
  constructor(private dispatch: ReturnType<typeof makeApi>["dispatch"], private ip = "10.0.0.1") {}
  async call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const [p, qs] = path.split("?");
    const req: ApiRequest = {
      method, path: p!, query: Object.fromEntries(new URLSearchParams(qs ?? "")),
      headers: { host: "localhost:4000", origin: ORIGIN, ...(this.cookie ? { cookie: this.cookie } : {}), ...headers },
      body: body ?? {}, ip: this.ip,
    };
    const res = await this.dispatch(req);
    const set = res.headers["Set-Cookie"];
    if (typeof set === "string") this.cookie = set.startsWith("hc_session=;") ? "" : set.split(";")[0]!;
    return { status: res.status, body: res.body as any, headers: res.headers };
  }
}

const signup = (b: Browser, email: string, extra: object = {}) =>
  b.call("POST", "/api/auth/register", { email, password: "Password123", businessName: "Test Kitchen", ownerName: "Tester", city: "Guntur", lat: GUNTUR.lat, lng: GUNTUR.lng, capacityUnits: 40, ...extra });

describe("HTTP layer", () => {
  it("health check with security headers", async () => {
    const { dispatch } = makeApi();
    const r = await new Browser(dispatch).call("GET", "/api/health");
    assert.equal(r.status, 200);
    assert.equal(r.headers["X-Content-Type-Options"], "nosniff");
    assert.equal(r.headers["X-Frame-Options"], "DENY");
    assert.equal(r.headers["Cache-Control"], "no-store");
  });

  it("404 for unknown routes and 405 with Allow for wrong methods", async () => {
    const b = new Browser(makeApi().dispatch);
    assert.equal((await b.call("GET", "/api/nope")).status, 404);
    const r = await b.call("DELETE", "/api/profile");
    assert.equal(r.status, 405);
    assert.match(String(r.headers["Allow"]), /GET/);
  });

  it("register sets an HttpOnly SameSite cookie; /me works with it and fails without", async () => {
    const { dispatch } = makeApi();
    const b = new Browser(dispatch);
    assert.equal((await b.call("GET", "/api/auth/me")).status, 401);
    const r = await signup(b, "a@test.example");
    assert.equal(r.status, 201);
    const setCookie = String(r.headers["Set-Cookie"]);
    assert.match(setCookie, /HttpOnly/);
    assert.match(setCookie, /SameSite=Lax/);
    assert.doesNotMatch(setCookie, /Secure/);
    const me = await b.call("GET", "/api/auth/me");
    assert.equal(me.status, 200);
    assert.equal(me.body.me.email, "a@test.example");
    assert.equal((await b.call("POST", "/api/auth/logout")).status, 204);
    assert.equal((await b.call("GET", "/api/auth/me")).status, 401);
  });

  it("adds Secure to the cookie when configured (production)", async () => {
    const b = new Browser(makeApi([], { secureCookies: true }).dispatch);
    assert.match(String((await signup(b, "a@test.example")).headers["Set-Cookie"]), /; Secure/);
  });

  it("never returns password hashes or other secrets", async () => {
    const b = new Browser(makeApi().dispatch);
    const r = await signup(b, "a@test.example");
    const profile = await b.call("GET", "/api/profile");
    for (const res of [r, profile]) assert.doesNotMatch(JSON.stringify(res.body), /passwordHash|scrypt\$/);
  });

  it("returns field-level validation errors and rejects unknown fields", async () => {
    const b = new Browser(makeApi().dispatch);
    const bad = await b.call("POST", "/api/auth/register", { email: "nope", password: "short", businessName: "x", ownerName: "y", city: "", lat: 200, lng: 0 });
    assert.equal(bad.status, 400);
    assert.equal(bad.body.error.code, "VALIDATION_ERROR");
    const paths = bad.body.error.details.map((d: { path: string }) => d.path);
    for (const p of ["email", "password", "businessName", "lat"]) assert.ok(paths.includes(p), p);
    const extra = await signup(b, "ok@test.example", { isSynthetic: true });
    assert.equal(extra.status, 400); // mass-assignment attempt
  });

  it("returns 409 for a duplicate email", async () => {
    const { dispatch } = makeApi();
    assert.equal((await signup(new Browser(dispatch), "a@test.example")).status, 201);
    assert.equal((await signup(new Browser(dispatch), "a@test.example")).status, 409);
  });

  it("blocks cross-origin state-changing requests but allows listed and same-host origins", async () => {
    const b = new Browser(makeApi().dispatch);
    const evil = await b.call("POST", "/api/auth/login", { email: "a@test.example", password: "x" }, { origin: "https://evil.example" });
    assert.equal(evil.status, 403);
    const sameHost = await b.call("POST", "/api/auth/login", { email: "a@test.example", password: "x" }, { origin: "http://localhost:4000" });
    assert.equal(sameHost.status, 401); // got past the origin check
    const listed = await b.call("POST", "/api/auth/login", { email: "a@test.example", password: "x" });
    assert.equal(listed.status, 401);
    const get = await b.call("GET", "/api/health", undefined, { origin: "https://evil.example" });
    assert.equal(get.status, 200); // reads are not state-changing
  });

  it("rate-limits repeated sign-in attempts per IP", async () => {
    const { dispatch } = makeApi([], { authAttemptsPerMinute: 5 });
    const b = new Browser(dispatch, "10.9.9.9");
    let last = { status: 0, headers: {} as Record<string, unknown> };
    for (let i = 0; i < 6; i++) last = await b.call("POST", "/api/auth/login", { email: "a@test.example", password: "wrong-password" });
    assert.equal(last.status, 429);
    assert.ok(last.headers["Retry-After"]);
    const other = await new Browser(dispatch, "10.1.1.1").call("POST", "/api/auth/login", { email: "a@test.example", password: "wrong-password" });
    assert.equal(other.status, 401);
  });

  it("hides internal errors behind a generic 500", async () => {
    const boom: Route = { method: "GET", path: "/api/boom", auth: false, handler: async () => { throw new Error("secret database detail"); } };
    const r = await new Browser(makeApi([boom]).dispatch).call("GET", "/api/boom");
    assert.equal(r.status, 500);
    assert.doesNotMatch(JSON.stringify(r.body), /secret database detail/);
  });

  it("rejects malformed ids with 404 and other users' orders with 404", async () => {
    const { dispatch, h } = makeApi();
    const a = new Browser(dispatch, "10.0.0.1");
    const b = new Browser(dispatch, "10.0.0.2");
    await signup(a, "a@test.example");
    await signup(b, "b@test.example");
    assert.equal((await a.call("GET", "/api/orders/not-a-uuid")).status, 404);
    const created = await a.call("POST", "/api/orders", { title: "Cakes", demandUnits: 100, ownCapacityUnits: 40, windowStart: WINDOW.start.toISOString(), windowEnd: WINDOW.end.toISOString(), preparationHours: 6, skills: SKILLS });
    assert.equal(created.status, 201);
    assert.equal((await b.call("GET", `/api/orders/${created.body.order.id}`)).status, 404);
    assert.equal((await b.call("POST", `/api/orders/${created.body.order.id}/recommendations`)).status, 404);
    assert.equal((await a.call("GET", `/api/orders/${created.body.order.id}`)).status, 200);
    void h;
  });

  it("full journey over HTTP: profile -> order -> recommendations -> request -> accept -> complete -> rate -> analytics", async () => {
    const { dispatch } = makeApi();
    const meera = new Browser(dispatch, "10.0.0.1");
    const lakshmi = new Browser(dispatch, "10.0.0.2");
    await signup(meera, "meera@test.example", { businessName: "Meera Cakes", capacityUnits: 40 });
    await signup(lakshmi, "lakshmi@test.example", { businessName: "Lakshmi Kitchen", capacityUnits: 120 });

    assert.equal((await lakshmi.call("PUT", "/api/profile/skills", { skills: SKILLS })).status, 200);
    assert.equal((await lakshmi.call("PUT", "/api/profile/availability", { slots: [{ weekday: 1, startMinute: 480, endMinute: 1200 }] })).status, 200);
    assert.equal((await lakshmi.call("PATCH", "/api/profile", { lat: GUNTUR.lat + 0.02, committedUnits: 20 })).status, 200);

    const order = (await meera.call("POST", "/api/orders", { title: "Wedding cakes", demandUnits: 100, ownCapacityUnits: 40, windowStart: WINDOW.start.toISOString(), windowEnd: WINDOW.end.toISOString(), preparationHours: 6, skills: SKILLS })).body.order;
    assert.equal(order.excessUnits, 60);

    const run = (await meera.call("POST", `/api/orders/${order.id}/recommendations`)).body.run;
    assert.equal(run.status, "RECOMMENDED");
    assert.equal(run.recommendations.length, 1);
    const rec = run.recommendations[0];
    assert.equal(rec.businessName, "Lakshmi Kitchen");
    assert.ok(rec.explanation.factors.length === 6);
    assert.equal(rec.lat, undefined); // exact coordinates are never exposed

    const sent = await meera.call("POST", `/api/orders/${order.id}/requests`, { partnerId: rec.entrepreneurId, runId: run.runId, message: "Please help" });
    assert.equal(sent.status, 201);
    const cid = sent.body.collaboration.id;

    const inbox = (await lakshmi.call("GET", "/api/collaborations?role=partner")).body.collaborations;
    assert.equal(inbox.length, 1);
    assert.deepEqual(inbox[0].allowedActions, ["accept", "reject"]);
    assert.equal((await lakshmi.call("POST", `/api/collaborations/${cid}/accept`)).body.collaboration.status, "accepted");
    assert.equal((await meera.call("POST", `/api/collaborations/${cid}/complete`)).body.collaboration.status, "completed");
    assert.equal((await meera.call("POST", `/api/collaborations/${cid}/ratings`, { stars: 5, comment: "Excellent" })).status, 201);
    assert.equal((await meera.call("POST", `/api/collaborations/${cid}/ratings`, { stars: 4 })).status, 409);
    assert.equal((await meera.call("POST", `/api/collaborations/${cid}/ratings`, { stars: 9 })).status, 400); // validated before anything else

    const a = (await meera.call("GET", "/api/analytics/summary")).body.analytics;
    assert.equal(a.acceptanceRate, 100);
    assert.equal(a.unitsOutsourced, 60);
    const prof = (await lakshmi.call("GET", "/api/profile")).body.profile;
    assert.equal(prof.reliability.ratingCount, 1);
  });

  it("email verification, password reset session invalidation, and rate limiting over HTTP", async () => {
    const { dispatch, h } = makeApi([], { authAttemptsPerMinute: 4 });
    const b = new Browser(dispatch, "10.2.2.2");
    const reg = await signup(b, "sec@test.example");
    assert.equal(reg.status, 201);
    assert.equal(reg.body.me.emailVerified, false);

    // Verification token from dev outbox verifies email once and rejects reuse
    const verifyMsg = h.outbox.find((m) => m.kind === "verification")!;
    assert.ok(verifyMsg);
    assert.equal((await b.call("POST", "/api/auth/verify-email", { token: verifyMsg.rawToken })).status, 200);
    assert.equal((await b.call("GET", "/api/auth/me")).body.me.emailVerified, true);
    assert.equal((await b.call("POST", "/api/auth/verify-email", { token: verifyMsg.rawToken })).status, 400);

    // Forgot password returns identical 200 for unknown and known email
    const fg1 = await b.call("POST", "/api/auth/forgot-password", { email: "nobody@test.example" });
    const fg2 = await b.call("POST", "/api/auth/forgot-password", { email: "sec@test.example" });
    assert.equal(fg1.status, 200);
    assert.equal(fg1.body.message, fg2.body.message);

    // Reset password invalidates existing session cookie
    const resetMsg = h.outbox.find((m) => m.kind === "password_reset")!;
    const oldCookie = b.cookie;
    const resetRes = await new Browser(dispatch, "10.3.3.3").call("POST", "/api/auth/reset-password", {
      token: resetMsg.rawToken,
      password: "NewPassword123",
    });
    assert.equal(resetRes.status, 200);

    // Replaying old session cookie is rejected because sessionVersion incremented
    const replay = new Browser(dispatch, "10.3.3.3");
    replay.cookie = oldCookie;
    assert.equal((await replay.call("GET", "/api/auth/me")).status, 401);

    // Rate limiting on forgot-password
    const rlBrowser = new Browser(dispatch, "10.4.4.4");
    for (let i = 0; i < 4; i++) assert.equal((await rlBrowser.call("POST", "/api/auth/forgot-password", { email: "x@test.example" })).status, 200);
    assert.equal((await rlBrowser.call("POST", "/api/auth/forgot-password", { email: "x@test.example" })).status, 429);
  });

  it("multi-partner split-plan, allocations, and reassign endpoints over HTTP", async () => {
    const { dispatch } = makeApi();
    const req = new Browser(dispatch, "10.5.0.1");
    const p1 = new Browser(dispatch, "10.5.0.2");
    const p2 = new Browser(dispatch, "10.5.0.3");
    const p3 = new Browser(dispatch, "10.5.0.4");

    await signup(req, "req@test.example", { businessName: "Req", capacityUnits: 40 });
    const p1Id = (await signup(p1, "p1@test.example", { businessName: "P1", capacityUnits: 50 })).body.me.entrepreneurId;
    const p2Id = (await signup(p2, "p2@test.example", { businessName: "P2", capacityUnits: 50 })).body.me.entrepreneurId;
    await signup(p3, "p3@test.example", { businessName: "P3", capacityUnits: 50 });

    for (const p of [p1, p2, p3]) {
      await p.call("PUT", "/api/profile/skills", { skills: SKILLS });
      await p.call("PUT", "/api/profile/availability", { slots: [{ weekday: 1, startMinute: 480, endMinute: 1200 }] });
    }

    const order = (await req.call("POST", "/api/orders", {
      title: "Split Cakes", demandUnits: 130, ownCapacityUnits: 40,
      windowStart: WINDOW.start.toISOString(), windowEnd: WINDOW.end.toISOString(), preparationHours: 6, skills: SKILLS,
    })).body.order; // excess 90

    const split = await req.call("POST", `/api/orders/${order.id}/split-plan`);
    assert.equal(split.status, 201);
    assert.equal(split.body.plan.status, "FULL_ALLOCATION");
    assert.equal(split.body.plan.allocations.length, 2);

    const alloc = await req.call("POST", `/api/orders/${order.id}/allocations`, {
      runId: split.body.plan.runId,
      message: "Split please",
      allocations: split.body.plan.allocations.map((a: { entrepreneurId: string; allocatedUnits: number }) => ({
        partnerId: a.entrepreneurId,
        quantityUnits: a.allocatedUnits,
      })),
    });
    assert.equal(alloc.status, 201);
    assert.equal(alloc.body.collaborations.length, 2);

    const c1 = alloc.body.collaborations.find((c: { counterpart: { entrepreneurId: string } }) => c.counterpart.entrepreneurId === p1Id);
    const c2 = alloc.body.collaborations.find((c: { counterpart: { entrepreneurId: string } }) => c.counterpart.entrepreneurId === p2Id);
    if (c1) await p1.call("POST", `/api/collaborations/${c1.id}/accept`);
    if (c2) await p2.call("POST", `/api/collaborations/${c2.id}/reject`);

    // Reassign remaining units
    const reassigned = await req.call("POST", `/api/orders/${order.id}/reassign`, { message: "Backup needed" });
    assert.equal(reassigned.status, 201);
    assert.equal(reassigned.body.created.length, 1);
  });

  it("delivers user-scoped notifications, supports marking read, and handles POST /api/collaborations/:id/start", async () => {
    const { dispatch } = makeApi();
    const req = new Browser(dispatch, "10.6.0.1");
    const p1 = new Browser(dispatch, "10.6.0.2");
    const outsider = new Browser(dispatch, "10.6.0.3");

    await signup(req, "notif-req@test.example", { businessName: "NReq", capacityUnits: 30 });
    const p1Id = (await signup(p1, "notif-p1@test.example", { businessName: "NP1", capacityUnits: 80 })).body.me.entrepreneurId;
    await signup(outsider, "notif-other@test.example", { businessName: "Other", capacityUnits: 80 });
    await p1.call("PUT", "/api/profile/skills", { skills: SKILLS });
    await p1.call("PUT", "/api/profile/availability", { slots: [{ weekday: 1, startMinute: 480, endMinute: 1200 }] });

    const order = (await req.call("POST", "/api/orders", {
      title: "Notify Order", demandUnits: 80, ownCapacityUnits: 30,
      windowStart: WINDOW.start.toISOString(), windowEnd: WINDOW.end.toISOString(), preparationHours: 6, skills: SKILLS,
    })).body.order;
    const run = (await req.call("POST", `/api/orders/${order.id}/recommendations`)).body.run;
    const collab = (await req.call("POST", `/api/orders/${order.id}/requests`, {
      partnerId: p1Id, runId: run.runId, message: "Please help",
    })).body.collaboration;

    const p1Notifs = await p1.call("GET", "/api/notifications");
    assert.equal(p1Notifs.status, 200);
    assert.equal(p1Notifs.body.unreadCount, 1);
    assert.equal(p1Notifs.body.notifications[0].type, "incoming_request");
    const notifId = p1Notifs.body.notifications[0].id as string;

    // Outsider cannot read/mark someone else's notification
    assert.equal((await outsider.call("POST", `/api/notifications/${notifId}/read`)).status, 404);

    // Partner marks read, accepts, and starts work
    assert.equal((await p1.call("POST", `/api/notifications/${notifId}/read`)).status, 200);
    assert.equal((await p1.call("GET", "/api/notifications")).body.unreadCount, 0);

    await p1.call("POST", `/api/collaborations/${collab.id}/accept`);
    const started = await p1.call("POST", `/api/collaborations/${collab.id}/start`);
    assert.equal(started.status, 200);
    assert.equal(started.body.collaboration.status, "in_progress");

    const reqNotifs = await req.call("GET", "/api/notifications");
    assert.ok(reqNotifs.body.unreadCount >= 2);
    assert.ok(reqNotifs.body.notifications.some((n: { type: string }) => n.type === "work_started"));
    assert.equal((await req.call("POST", "/api/notifications/read-all")).status, 200);
    assert.equal((await req.call("GET", "/api/notifications")).body.unreadCount, 0);
  });

  it("supports cross-origin SameSite=None; Secure cookies across login and protected routes while rejecting bad credentials", async () => {
    const prodOrigin = "https://homecollab-wheat.vercel.app";
    const { dispatch } = makeApi([], {
      secureCookies: true,
      cookieSameSite: "None",
      allowedOrigins: [prodOrigin],
    });
    const b = new Browser(dispatch, "10.3.3.3");
    const call = (method: string, path: string, body?: unknown) => b.call(method, path, body, { origin: prodOrigin });

    const reg = await call("POST", "/api/auth/register", {
      email: "cross@test.example",
      password: "Password123",
      businessName: "Cross Origin Kitchen",
      ownerName: "Owner",
      city: "Guntur",
      lat: GUNTUR.lat,
      lng: GUNTUR.lng,
      capacityUnits: 30,
    });
    assert.equal(reg.status, 201);
    assert.match(String(reg.headers["Set-Cookie"]), /SameSite=None; Secure/);

    const logout = await call("POST", "/api/auth/logout");
    assert.equal(logout.status, 204);
    assert.match(String(logout.headers["Set-Cookie"]), /SameSite=None; Secure; Max-Age=0/);
    assert.equal((await call("GET", "/api/profile")).status, 401);

    const badLogin = await call("POST", "/api/auth/login", { email: "cross@test.example", password: "WrongPassword" });
    assert.equal(badLogin.status, 401);

    const login = await call("POST", "/api/auth/login", { email: "cross@test.example", password: "Password123" });
    assert.equal(login.status, 200);
    assert.match(String(login.headers["Set-Cookie"]), /HttpOnly; SameSite=None; Secure/);

    for (const path of ["/api/auth/me", "/api/notifications", "/api/orders", "/api/profile", "/api/analytics/summary", "/api/collaborations"]) {
      const res = await call("GET", path);
      assert.equal(res.status, 200, `Expected 200 for ${path}`);
    }
  });
});
