/**
 * Contract tests for the Repo port. The SAME tests run against:
 *   - MemoryRepo (always), and
 *   - DrizzleRepo on PostgreSQL (only when TEST_DATABASE_URL is set; skipped otherwise).
 * The PostgreSQL run has NOT been executed in the environment where this was written.
 */
import { after, beforeEach, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { MemoryRepo } from "../src/domain/memoryRepo";
import { UniqueViolationError, type Repo } from "../src/domain/repo";
import type { EntrepreneurRecord, OrderRecord, RatingRecord, RequestRecord, RunRecord, UserRecord } from "../src/domain/types";
import { randomUUID } from "node:crypto";

const T = (s: string) => new Date(`2026-12-0${s}:00:00Z`);
const BIG = { minLat: -90, maxLat: 90, minLng: -180, maxLng: 180 };

function user(email: string): UserRecord {
  return { id: randomUUID(), email, passwordHash: "scrypt$x", emailVerifiedAt: null, sessionVersion: 1, createdAt: T("1T10") };
}
function ent(userId: string, name: string, o: Partial<EntrepreneurRecord> = {}): EntrepreneurRecord {
  return {
    id: randomUUID(), userId, businessName: name, ownerName: name, bio: "", city: "Guntur", lat: 16.3, lng: 80.4, utcOffsetMinutes: 330,
    capacityUnits: 100, committedUnits: 0, openToCollab: true, declaredExperienceOrders: 0, isSynthetic: false, createdAt: T("1T10"), updatedAt: T("1T10"), ...o,
  };
}
function order(requesterId: string, o: Partial<OrderRecord> = {}): OrderRecord {
  return {
    id: randomUUID(), requesterId, title: "Order", description: "", demandUnits: 100, ownCapacityUnits: 40, excessUnits: 60,
    windowStart: T("8T03"), windowEnd: T("8T13"), preparationHours: 6, maxDistanceKm: 15, lat: 16.3, lng: 80.4, status: "open",
    skills: ["cake baking", "decoration"], isSynthetic: false, createdAt: T("2T10"), updatedAt: T("2T10"), ...o,
  };
}
function request(orderId: string, requesterId: string, partnerId: string, o: Partial<RequestRecord> = {}): RequestRecord {
  return {
    id: randomUUID(), orderId, requesterId, partnerId, runId: null, quantityUnits: 60, message: "", status: "pending", matchScore: 0.9, matchRank: 1,
    distanceKm: 3.2, cancelledBy: null, createdAt: T("3T10"), respondedAt: null, acceptedAt: null, startedAt: null, completedAt: null, updatedAt: T("3T10"), ...o,
  };
}
function run(orderId: string, o: Partial<RunRecord> = {}): RunRecord {
  return {
    id: randomUUID(), orderId, createdAt: T("2T11"), engineVersion: "0.1.0", status: "RECOMMENDED", excessUnits: 60, evaluated: 5, feasible: 2, durationMs: 2,
    result: { engineVersion: "0.1.0", status: "RECOMMENDED", excessUnits: 60, diagnostics: { evaluated: 5, feasible: 2, rejectedByReason: { CAPACITY: 3 } }, recommendations: [] }, ...o,
  };
}
function rating(requestId: string, raterId: string, rateeId: string, stars: number): RatingRecord {
  return { id: randomUUID(), requestId, raterId, rateeId, stars, comment: "ok", createdAt: T("5T10") };
}

async function twoPeople(repo: Repo) {
  const ua = user(`a-${randomUUID()}@x.test`), ub = user(`b-${randomUUID()}@x.test`);
  const a = ent(ua.id, "Alpha"), b = ent(ub.id, "Beta");
  await repo.createUserWithProfile(ua, a);
  await repo.createUserWithProfile(ub, b);
  return { ua, ub, a, b };
}

interface Ctx { repo: Repo }

function contract(name: string, setup: () => Promise<{ ctx: Ctx; reset: () => Promise<void>; close: () => Promise<void> }>, opts: { skip?: string } = {}) {
  describe(`Repo contract: ${name}`, { skip: opts.skip }, () => {
    let h: Awaited<ReturnType<typeof setup>>;
    before(async () => { h = await setup(); });
    after(async () => { await h.close(); });
    beforeEach(async () => { await h.reset(); });
    const repo = () => h.ctx.repo;

    it("creates users with profiles and enforces unique e-mail without leaving partial data", async () => {
      const { ua, a } = await twoPeople(repo());
      assert.equal((await repo().findUserByEmail(ua.email))?.id, ua.id);
      assert.equal((await repo().getEntrepreneurByUserId(ua.id))?.id, a.id);
      const dup = user(ua.email);
      const orphan = ent(dup.id, "Orphan");
      await assert.rejects(() => repo().createUserWithProfile(dup, orphan), (e) => e instanceof UniqueViolationError && e.constraint === "email");
      assert.equal(await repo().getEntrepreneur(orphan.id), null);
    });

    it("updates a profile and stamps updatedAt", async () => {
      const { a } = await twoPeople(repo());
      const u = await repo().updateEntrepreneur(a.id, { capacityUnits: 50, committedUnits: 10, openToCollab: false }, T("4T10"));
      assert.equal(u.capacityUnits, 50);
      assert.equal(u.openToCollab, false);
      assert.equal(u.updatedAt.getTime(), T("4T10").getTime());
    });

    it("replaces skills and availability", async () => {
      const { a } = await twoPeople(repo());
      await repo().setSkills(a.id, ["cake baking", "cookies"]);
      await repo().setSkills(a.id, ["cookies", "sweets"]);
      assert.deepEqual(await repo().getSkills(a.id), ["cookies", "sweets"]);
      assert.ok((await repo().listSkillCatalog()).includes("cake baking")); // catalog keeps known names
      await repo().replaceSlots(a.id, [{ weekday: 1, startMinute: 480, endMinute: 1200 }, { weekday: 2, startMinute: 0, endMinute: 60 }]);
      await repo().replaceSlots(a.id, [{ weekday: 3, startMinute: 600, endMinute: 660 }]);
      assert.deepEqual(await repo().getSlots(a.id), [{ weekday: 3, startMinute: 600, endMinute: 660 }]);
    });

    it("lists candidate bundles inside the box, open to collaboration, excluding the requester", async () => {
      const { a, b } = await twoPeople(repo());
      const uc = user(`c-${randomUUID()}@x.test`), ud = user(`d-${randomUUID()}@x.test`), ue = user(`e-${randomUUID()}@x.test`);
      const far = ent(uc.id, "Far", { lat: 20, lng: 85 });
      const closed = ent(ud.id, "Closed", { openToCollab: false });
      const near = ent(ue.id, "Near", { lat: 16.31, lng: 80.41 });
      for (const [u, e] of [[uc, far], [ud, closed], [ue, near]] as const) await repo().createUserWithProfile(u, e);
      await repo().setSkills(near.id, ["cake baking"]);
      await repo().replaceSlots(near.id, [{ weekday: 1, startMinute: 480, endMinute: 600 }]);
      const out = await repo().listCandidateBundles({ excludeId: a.id, bbox: { minLat: 16, maxLat: 17, minLng: 80, maxLng: 81 } });
      assert.deepEqual(out.map((x) => x.entrepreneur.businessName).sort(), ["Beta", "Near"]);
      const nearBundle = out.find((x) => x.entrepreneur.id === near.id)!;
      assert.deepEqual(nearBundle.skills, ["cake baking"]);
      assert.equal(nearBundle.slots.length, 1);
      void b;
    });

    it("stores orders with skills; lists newest first; updates status", async () => {
      const { a } = await twoPeople(repo());
      const o1 = order(a.id, { title: "Old", createdAt: T("2T10") });
      const o2 = order(a.id, { title: "New", createdAt: T("3T10") });
      await repo().createOrder(o1);
      await repo().createOrder(o2);
      assert.deepEqual((await repo().getOrder(o1.id))?.skills, ["cake baking", "decoration"]);
      assert.deepEqual((await repo().listOrdersByRequester(a.id, 10)).map((o) => o.title), ["New", "Old"]);
      await repo().updateOrderStatus(o1.id, "matched", T("4T10"));
      assert.equal((await repo().getOrder(o1.id))?.status, "matched");
      assert.equal((await repo().getOrdersByIds([o1.id, o2.id])).length, 2);
    });

    it("stores recommendation runs and reports the average duration", async () => {
      const { a } = await twoPeople(repo());
      const o = order(a.id);
      await repo().createOrder(o);
      assert.equal(await repo().averageRunDurationMs(a.id), null);
      await repo().createRun(run(o.id, { durationMs: 2, createdAt: T("2T11") }));
      const later = run(o.id, { durationMs: 4, createdAt: T("2T12") });
      await repo().createRun(later);
      assert.equal((await repo().getLatestRun(o.id))?.id, later.id);
      assert.equal((await repo().getRun(later.id))?.result.diagnostics.rejectedByReason["CAPACITY"], 3);
      assert.equal(await repo().averageRunDurationMs(a.id), 3);
    });

    it("updates user verification and sessionVersion, and enforces one-time unexpired auth tokens", async () => {
      const { ua } = await twoPeople(repo());
      const updated = await repo().updateUser(ua.id, { emailVerifiedAt: T("2T10"), sessionVersion: 2 });
      assert.equal(updated.emailVerifiedAt?.getTime(), T("2T10").getTime());
      assert.equal(updated.sessionVersion, 2);

      await repo().createAuthToken({
        id: randomUUID(), userId: ua.id, purpose: "email_verification", tokenHash: "hash-active",
        expiresAt: T("3T10"), usedAt: null, createdAt: T("2T10"),
      });
      await repo().createAuthToken({
        id: randomUUID(), userId: ua.id, purpose: "email_verification", tokenHash: "hash-expired",
        expiresAt: T("2T11"), usedAt: null, createdAt: T("2T10"),
      });
      // Wrong purpose or expired fails
      assert.equal(await repo().consumeAuthToken("hash-active", "password_reset", T("2T12")), null);
      assert.equal(await repo().consumeAuthToken("hash-expired", "email_verification", T("2T12")), null);
      // First valid consumption succeeds, second reuse fails
      const consumed = await repo().consumeAuthToken("hash-active", "email_verification", T("2T12"));
      assert.equal(consumed?.userId, ua.id);
      assert.equal(await repo().consumeAuthToken("hash-active", "email_verification", T("2T13")), null);
    });

    it("enforces one live/completed allocation per partner and supports multiple distinct partners on an order", async () => {
      const { a, b } = await twoPeople(repo());
      const uc = user(`c-${randomUUID()}@x.test`);
      const c = ent(uc.id, "Gamma");
      await repo().createUserWithProfile(uc, c);
      const o = order(a.id);
      await repo().createOrder(o);
      assert.equal((await repo().getOrder(o.id, { forUpdate: true }))?.id, o.id);
      const r1 = request(o.id, a.id, b.id, { quantityUnits: 30 });
      await repo().createRequest(r1);
      assert.equal((await repo().findActiveRequest(o.id, b.id))?.id, r1.id);
      await assert.rejects(() => repo().createRequest(request(o.id, a.id, b.id, { quantityUnits: 30 })), (e) => e instanceof UniqueViolationError && e.constraint === "active_request");
      const r2 = request(o.id, a.id, c.id, { quantityUnits: 30 });
      await repo().createRequest(r2);
      await repo().updateRequest(r1.id, { status: "accepted", acceptedAt: T("4T10"), respondedAt: T("4T10"), updatedAt: T("4T10") });
      await repo().updateRequest(r2.id, { status: "accepted", acceptedAt: T("4T11"), respondedAt: T("4T11"), updatedAt: T("4T11") });
      assert.equal((await repo().getRequest(r2.id))?.status, "accepted");
      // cancelling frees the slot for a new request to partner b
      await repo().updateRequest(r1.id, { status: "cancelled", cancelledBy: "partner", updatedAt: T("4T13") });
      await repo().createRequest(request(o.id, a.id, b.id, { quantityUnits: 30 }));
    });

    it("lists requests by order and by role, newest first", async () => {
      const { a, b } = await twoPeople(repo());
      const o = order(a.id);
      await repo().createOrder(o);
      const older = request(o.id, a.id, b.id, { status: "rejected", createdAt: T("3T10") });
      const newer = request(o.id, a.id, b.id, { createdAt: T("4T10") });
      await repo().createRequest(older);
      await repo().createRequest(newer);
      assert.deepEqual((await repo().listRequestsForOrder(o.id)).map((r) => r.id), [newer.id, older.id]);
      assert.equal((await repo().listRequestsForEntrepreneur(a.id, "requester")).length, 2);
      assert.equal((await repo().listRequestsForEntrepreneur(a.id, "partner")).length, 0);
      assert.equal((await repo().listRequestsForEntrepreneur(b.id, "partner")).length, 2);
    });

    it("keeps one rating per rater and computes reliability aggregates (withdrawals count as 1 star)", async () => {
      const { a, b } = await twoPeople(repo());
      const o1 = order(a.id), o2 = order(a.id);
      await repo().createOrder(o1);
      await repo().createOrder(o2);
      const done = request(o1.id, a.id, b.id, { status: "completed", acceptedAt: T("4T10"), completedAt: T("5T10") });
      const withdrawn = request(o2.id, a.id, b.id, { status: "cancelled", cancelledBy: "partner", acceptedAt: T("4T10") });
      await repo().createRequest(done);
      await repo().createRequest(withdrawn);
      await repo().createRating(rating(done.id, a.id, b.id, 5));
      await assert.rejects(() => repo().createRating(rating(done.id, a.id, b.id, 4)), (e) => e instanceof UniqueViolationError && e.constraint === "rating");
      await repo().createRating(rating(done.id, b.id, a.id, 3));
      assert.equal((await repo().listRatingsForRequests([done.id])).length, 2);
      assert.equal((await repo().listRatingsReceived(b.id)).length, 1);
      const agg = await repo().getReliabilityAggregates([a.id, b.id]);
      assert.deepEqual(agg.get(b.id), { count: 2, sumStars: 6 }); // 5 stars + 1 (withdrawal)
      assert.deepEqual(agg.get(a.id), { count: 1, sumStars: 3 });
      const counts = await repo().getCompletedCounts([a.id, b.id]);
      assert.equal(counts.get(a.id), 1);
      assert.equal(counts.get(b.id), 1);
    });

    it("rolls back every change made inside a failed transaction", async () => {
      const { a } = await twoPeople(repo());
      await assert.rejects(() =>
        repo().transaction(async (tx) => {
          await tx.updateEntrepreneur(a.id, { committedUnits: 77 }, T("4T10"));
          throw new Error("boom");
        }),
      );
      assert.equal((await repo().getEntrepreneur(a.id))?.committedUnits, 0);
      const value = await repo().transaction(async (tx) => {
        await tx.updateEntrepreneur(a.id, { committedUnits: 5 }, T("4T11"));
        return (await tx.getEntrepreneur(a.id, { forUpdate: true }))?.committedUnits;
      });
      assert.equal(value, 5);
      assert.equal((await repo().getEntrepreneur(a.id))?.committedUnits, 5);
    });

    it("deleting users by e-mail suffix cascades to everything they own", async () => {
      const ua = user("one@gone.test"), ub = user("two@keep.example");
      const a = ent(ua.id, "Gone"), b = ent(ub.id, "Keep");
      await repo().createUserWithProfile(ua, a);
      await repo().createUserWithProfile(ub, b);
      const o = order(a.id);
      await repo().createOrder(o);
      const r = request(o.id, a.id, b.id);
      await repo().createRequest(r);
      assert.equal(await repo().deleteUsersByEmailSuffix("@gone.test"), 1);
      assert.equal(await repo().getEntrepreneur(a.id), null);
      assert.equal(await repo().getOrder(o.id), null);
      assert.equal(await repo().getRequest(r.id), null);
      assert.ok(await repo().getEntrepreneur(b.id));
    });
  });
}

contract("MemoryRepo", async () => {
  const ctx: Ctx = { repo: new MemoryRepo() };
  return { ctx, reset: async () => { ctx.repo = new MemoryRepo(); }, close: async () => {} };
});

const dbUrl = process.env["TEST_DATABASE_URL"];
if (dbUrl) {
  contract("DrizzleRepo (PostgreSQL)", async () => {
    const { createDb } = await import("../src/db/client");
    const { DrizzleRepo } = await import("../src/db/drizzleRepo");
    const { runMigrations } = await import("../src/db/migrate");
    const { db, pool } = createDb(dbUrl);
    await runMigrations(pool, () => {});
    const ctx: Ctx = { repo: new DrizzleRepo(db) };
    return {
      ctx,
      reset: async () => { await pool.query("TRUNCATE users, skills CASCADE"); },
      close: async () => { await pool.end(); },
    };
  });
} else {
  contract("DrizzleRepo (PostgreSQL)", async () => ({ ctx: { repo: new MemoryRepo() }, reset: async () => {}, close: async () => {} }), {
    skip: "set TEST_DATABASE_URL to run against PostgreSQL",
  });
}
