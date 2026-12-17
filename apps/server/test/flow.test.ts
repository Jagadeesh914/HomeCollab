import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { AppError } from "../src/domain/errors";
import { createHarness, makeUser, orderInput, WINDOW, NOW, GUNTUR } from "./harness";

const status = (code: number) => (e: unknown) => e instanceof AppError && e.status === code;
const code = (c: string) => (e: unknown) => e instanceof AppError && e.code === c;
const km = (n: number) => n / 111.195; // degrees of latitude

describe("profiles", () => {
  it("returns free capacity, workload ratio and cold-start reliability", async () => {
    const h = createHarness();
    const u = await makeUser(h, "Asha", { capacity: 50, committed: 20 });
    const p = await h.services.profile.get(u);
    assert.equal(p.availableCapacity, 30);
    assert.equal(p.workloadRatio, 0.4);
    assert.equal(p.reliability.ratingCount, 0);
    assert.equal(p.reliability.score, 0.75);
    assert.equal(p.reliability.averageStars, null);
  });
  it("rejects committed units above capacity (also when lowering capacity)", async () => {
    const h = createHarness();
    const u = await makeUser(h, "Asha", { capacity: 50, committed: 20 });
    await assert.rejects(() => h.services.profile.update(u, { committedUnits: 60 }), status(400));
    await assert.rejects(() => h.services.profile.update(u, { capacityUnits: 10 }), status(400));
    const ok = await h.services.profile.update(u, { capacityUnits: 80, committedUnits: 60 });
    assert.equal(ok.availableCapacity, 20);
  });
  it("normalises skills and rejects overlapping availability", async () => {
    const h = createHarness();
    const u = await makeUser(h, "Asha");
    assert.deepEqual(await h.services.profile.setSkills(u, ["  Cake   Baking ", "cake baking", "Cookies"]), ["cake baking", "cookies"]);
    await assert.rejects(
      () => h.services.profile.setAvailability(u, [{ weekday: 0, startMinute: 600, endMinute: 720 }, { weekday: 0, startMinute: 700, endMinute: 800 }]),
      status(400),
    );
  });
});

describe("orders", () => {
  it("computes the excess workload E = max(0, D - C)", async () => {
    const h = createHarness();
    const u = await makeUser(h, "Meera");
    const o = await h.services.orders.create(u, orderInput());
    assert.equal(o.excessUnits, 60);
    assert.equal(o.status, "open");
  });
  it("defaults own capacity to the requester's free capacity", async () => {
    const h = createHarness();
    const u = await makeUser(h, "Meera", { capacity: 50, committed: 10 });
    const o = await h.services.orders.create(u, orderInput({ ownCapacityUnits: undefined }));
    assert.equal(o.ownCapacityUnits, 40);
    assert.equal(o.excessUnits, 60);
  });
  it("refuses an order that needs no collaboration", async () => {
    const h = createHarness();
    const u = await makeUser(h, "Meera");
    await assert.rejects(() => h.services.orders.create(u, orderInput({ demandUnits: 30 })), code("NO_EXCESS"));
  });
  it("validates the time window", async () => {
    const h = createHarness();
    const u = await makeUser(h, "Meera");
    await assert.rejects(() => h.services.orders.create(u, orderInput({ windowStart: new Date(NOW.getTime() - 1000) })), status(400));
    await assert.rejects(() => h.services.orders.create(u, orderInput({ windowEnd: WINDOW.start })), status(400));
    await assert.rejects(() => h.services.orders.create(u, orderInput({ preparationHours: 11 })), status(400));
    await assert.rejects(() => h.services.orders.create(u, orderInput({ windowEnd: new Date(WINDOW.start.getTime() + 15 * 86_400_000) })), status(400));
    await assert.rejects(() => h.services.orders.create(u, orderInput({ skills: ["  "] })), status(400));
  });
  it("hides other users' orders (404, not 403)", async () => {
    const h = createHarness();
    const a = await makeUser(h, "Meera");
    const b = await makeUser(h, "Other");
    const o = await h.services.orders.create(a, orderInput());
    await assert.rejects(() => h.services.orders.get(b, o.id), status(404));
    await assert.rejects(() => h.services.recommendations.run(b, o.id), status(404));
    assert.equal((await h.services.orders.list(b)).length, 0);
  });
  it("cancels an open order and its pending requests", async () => {
    const h = createHarness();
    const a = await makeUser(h, "Meera");
    const p = await makeUser(h, "Partner", { lat: GUNTUR.lat + km(2) });
    const o = await h.services.orders.create(a, orderInput());
    const run = await h.services.recommendations.run(a, o.id);
    const req = await h.services.collaborations.sendRequest(a, o.id, { partnerId: p.entrepreneurId, runId: run.runId, message: "" });
    assert.equal((await h.services.orders.cancel(a, o.id)).status, "cancelled");
    assert.equal((await h.services.collaborations.one(a, req.id)).status, "cancelled");
    await assert.rejects(() => h.services.orders.cancel(a, o.id), status(409));
  });
});

describe("recommendations (matching engine integration)", () => {
  it("ranks feasible partners, excludes infeasible ones, and logs the run", async () => {
    const h = createHarness();
    const a = await makeUser(h, "Meera", { capacity: 40 });
    const near = await makeUser(h, "Near", { lat: GUNTUR.lat + km(1), declaredExperience: 30 });
    const far = await makeUser(h, "Far", { lat: GUNTUR.lat + km(12) });
    await makeUser(h, "NoCapacity", { capacity: 50, committed: 45, lat: GUNTUR.lat + km(2) });
    await makeUser(h, "WrongSkills", { skills: ["pickles"], lat: GUNTUR.lat + km(2) });
    await makeUser(h, "Unavailable", { slots: [], lat: GUNTUR.lat + km(2) });
    await makeUser(h, "TooFarAway", { lat: GUNTUR.lat + km(40) });

    const o = await h.services.orders.create(a, orderInput());
    const run = await h.services.recommendations.run(a, o.id);

    assert.equal(run.status, "RECOMMENDED");
    assert.equal(run.excessUnits, 60);
    assert.deepEqual(run.recommendations.map((r) => r.entrepreneurId), [near.entrepreneurId, far.entrepreneurId]);
    const top = run.recommendations[0]!;
    assert.equal(top.rank, 1);
    const sum = Object.values(top.contributions).reduce((s, v) => s + v, 0);
    assert.ok(Math.abs(sum - top.score) < 1e-9);
    assert.ok(top.explanation.summary.startsWith("Match score"));
    // The bounding-box prefilter drops the 40 km candidate before the engine sees it.
    assert.equal(run.diagnostics.evaluated, 5); // near, far, NoCapacity, WrongSkills, Unavailable
    assert.equal(run.diagnostics.rejectedByReason.CAPACITY, 1);
    assert.equal(run.diagnostics.rejectedByReason.SKILLS, 1);
    assert.ok(run.diagnostics.rejectedByReason.AVAILABILITY >= 1);

    const latest = await h.services.recommendations.latest(a, o.id);
    assert.equal(latest.runId, run.runId);
  });
  it("reports NO_SUITABLE_COLLABORATOR instead of forcing a poor match", async () => {
    const h = createHarness();
    const a = await makeUser(h, "Meera", { capacity: 40 });
    await makeUser(h, "Small", { capacity: 30, lat: GUNTUR.lat + km(1) });
    const o = await h.services.orders.create(a, orderInput({ demandUnits: 600 }));
    const run = await h.services.recommendations.run(a, o.id);
    assert.equal(run.status, "NO_SUITABLE_COLLABORATOR");
    assert.equal(run.recommendations.length, 0);
    assert.equal(run.diagnostics.rejectedByReason.CAPACITY, 1);
  });
  it("never recommends the requester or entrepreneurs who opted out", async () => {
    const h = createHarness();
    const a = await makeUser(h, "Meera");
    const out = await makeUser(h, "OptedOut", { lat: GUNTUR.lat + km(1) });
    await h.services.profile.update(out, { openToCollab: false });
    const o = await h.services.orders.create(a, orderInput());
    const run = await h.services.recommendations.run(a, o.id);
    assert.equal(run.recommendations.length, 0);
  });
  it("an experienced, well-rated partner outranks an unrated newcomer of equal fit", async () => {
    const h = createHarness();
    const a = await makeUser(h, "Meera");
    const rookie = await makeUser(h, "Rookie", { lat: GUNTUR.lat + km(2) });
    const pro = await makeUser(h, "Pro", { lat: GUNTUR.lat + km(2), declaredExperience: 40 });
    // Give "Pro" a good rating history through a completed collaboration.
    const o1 = await h.services.orders.create(a, orderInput());
    const r1 = await h.services.recommendations.run(a, o1.id);
    const c1 = await h.services.collaborations.sendRequest(a, o1.id, { partnerId: pro.entrepreneurId, runId: r1.runId, message: "" });
    await h.services.collaborations.accept(pro, c1.id);
    await h.services.collaborations.complete(a, c1.id);
    await h.services.collaborations.rate(a, c1.id, { stars: 5, comment: "Great" });
    const o2 = await h.services.orders.create(a, orderInput());
    const r2 = await h.services.recommendations.run(a, o2.id);
    assert.equal(r2.recommendations[0]!.entrepreneurId, pro.entrepreneurId);
    assert.equal(r2.recommendations[1]!.entrepreneurId, rookie.entrepreneurId);
  });

  it("capacity headroom influences ranking when other factors are equal and breakdowns match", async () => {
    const h = createHarness();
    const a = await makeUser(h, "Meera", { capacity: 40 });
    const tight = await makeUser(h, "Tight", { capacity: 60, committed: 0, lat: GUNTUR.lat + km(2) });
    const roomy = await makeUser(h, "Roomy", { capacity: 180, committed: 0, lat: GUNTUR.lat + km(2) });
    const o = await h.services.orders.create(a, orderInput()); // excess = 60
    const run = await h.services.recommendations.run(a, o.id);
    assert.deepEqual(run.recommendations.map((r) => r.entrepreneurId), [roomy.entrepreneurId, tight.entrepreneurId]);
    const [top, second] = run.recommendations;
    assert.ok(top!.factors.capacity > second!.factors.capacity);
    assert.ok(top!.contributions.capacity > second!.contributions.capacity);
    for (const r of run.recommendations) {
      const sum = r.explanation.factors.reduce((acc, f) => acc + f.weight * f.score, 0);
      assert.ok(Math.abs(sum - r.score) < 1e-9);
      assert.equal(r.explanation.factors.find((f) => f.key === "capacity")!.score, r.factors.capacity);
    }
  });
});

describe("collaboration lifecycle", () => {
  async function setup() {
    const h = createHarness();
    const req = await makeUser(h, "Meera", { capacity: 40 });
    const p1 = await makeUser(h, "P1", { lat: GUNTUR.lat + km(1) });
    const p2 = await makeUser(h, "P2", { lat: GUNTUR.lat + km(3) });
    const order = await h.services.orders.create(req, orderInput());
    const run = await h.services.recommendations.run(req, order.id);
    return { h, req, p1, p2, order, run };
  }

  it("sends a request only to a recommended partner from a run of this order", async () => {
    const { h, req, order, run } = await setup();
    const stranger = await makeUser(h, "Stranger", { lat: GUNTUR.lat + km(1), skills: ["pickles"] });
    await assert.rejects(() => h.services.collaborations.sendRequest(req, order.id, { partnerId: stranger.entrepreneurId, runId: run.runId, message: "" }), code("NOT_RECOMMENDED"));
    await assert.rejects(() => h.services.collaborations.sendRequest(req, order.id, { partnerId: req.entrepreneurId, runId: run.runId, message: "" }), status(400));
    const other = await h.services.orders.create(req, orderInput({ title: "Second" }));
    await assert.rejects(() => h.services.collaborations.sendRequest(req, other.id, { partnerId: run.recommendations[0]!.entrepreneurId, runId: run.runId, message: "" }), code("INVALID_RUN"));
  });

  it("records score, rank and distance at request time and blocks duplicates", async () => {
    const { h, req, order, run } = await setup();
    const top = run.recommendations[0]!;
    const c = await h.services.collaborations.sendRequest(req, order.id, { partnerId: top.entrepreneurId, runId: run.runId, message: "Can you help?" });
    assert.equal(c.status, "pending");
    assert.equal(c.matchRank, 1);
    assert.equal(c.matchScore, top.score);
    assert.equal(c.distanceKm, top.distanceKm);
    assert.equal(c.quantityUnits, 60);
    assert.deepEqual(c.allowedActions, ["cancel"]);
    await assert.rejects(() => h.services.collaborations.sendRequest(req, order.id, { partnerId: top.entrepreneurId, runId: run.runId, message: "" }), status(409));
    const refreshed = await h.services.recommendations.latest(req, order.id);
    assert.equal(refreshed.recommendations[0]!.requestStatus, "pending");
  });

  it("accept: reserves capacity, matches the order, cancels other pending requests", async () => {
    const { h, req, p1, p2, order, run } = await setup();
    const c1 = await h.services.collaborations.sendRequest(req, order.id, { partnerId: p1.entrepreneurId, runId: run.runId, message: "" });
    const c2 = await h.services.collaborations.sendRequest(req, order.id, { partnerId: p2.entrepreneurId, runId: run.runId, message: "" });
    await assert.rejects(() => h.services.collaborations.accept(req, c1.id), status(403)); // requester cannot accept
    const accepted = await h.services.collaborations.accept(p1, c1.id);
    assert.equal(accepted.status, "accepted");
    assert.equal((await h.services.profile.get(p1)).committedUnits, 60);
    assert.equal((await h.services.orders.get(req, order.id)).status, "matched");
    const other = await h.services.collaborations.one(p2, c2.id);
    assert.equal(other.status, "cancelled");
    assert.equal(other.cancelledBy, "system");
    await assert.rejects(() => h.services.collaborations.accept(p1, c1.id), status(409)); // not pending any more
  });

  it("accept fails without enough free capacity and changes nothing", async () => {
    const { h, req, p1, order, run } = await setup();
    const c = await h.services.collaborations.sendRequest(req, order.id, { partnerId: p1.entrepreneurId, runId: run.runId, message: "" });
    await h.services.profile.update(p1, { committedUnits: 50 }); // only 50 free, 60 needed
    await assert.rejects(() => h.services.collaborations.accept(p1, c.id), status(409));
    assert.equal((await h.services.collaborations.one(p1, c.id)).status, "pending");
    assert.equal((await h.services.profile.get(p1)).committedUnits, 50);
    assert.equal((await h.services.orders.get(req, order.id)).status, "open");
  });

  it("reject: only the invited partner, only while pending", async () => {
    const { h, req, p1, p2, order, run } = await setup();
    const c = await h.services.collaborations.sendRequest(req, order.id, { partnerId: p1.entrepreneurId, runId: run.runId, message: "" });
    await assert.rejects(() => h.services.collaborations.reject(p2, c.id), status(404)); // not a party
    await assert.rejects(() => h.services.collaborations.reject(req, c.id), status(403));
    assert.equal((await h.services.collaborations.reject(p1, c.id)).status, "rejected");
    await assert.rejects(() => h.services.collaborations.reject(p1, c.id), status(409));
    assert.equal((await h.services.orders.get(req, order.id)).status, "open");
  });

  it("complete frees capacity, fulfils the order and enables one rating per side", async () => {
    const { h, req, p1, order, run } = await setup();
    const c = await h.services.collaborations.sendRequest(req, order.id, { partnerId: p1.entrepreneurId, runId: run.runId, message: "" });
    await h.services.collaborations.accept(p1, c.id);
    await assert.rejects(() => h.services.collaborations.rate(req, c.id, { stars: 5, comment: "" }), status(409)); // not completed yet
    await assert.rejects(() => h.services.collaborations.complete(p1, c.id), status(403));
    const done = await h.services.collaborations.complete(req, c.id);
    assert.equal(done.status, "completed");
    assert.deepEqual(done.allowedActions, ["rate"]);
    assert.equal((await h.services.profile.get(p1)).committedUnits, 0);
    assert.equal((await h.services.orders.get(req, order.id)).status, "fulfilled");

    const rated = await h.services.collaborations.rate(req, c.id, { stars: 4, comment: "Good work" });
    assert.equal(rated.myRating?.stars, 4);
    assert.deepEqual(rated.allowedActions, []);
    await assert.rejects(() => h.services.collaborations.rate(req, c.id, { stars: 5, comment: "" }), status(409));
    const theirView = await h.services.collaborations.rate(p1, c.id, { stars: 5, comment: "Easy to work with" });
    assert.equal(theirView.theirRating?.stars, 4);

    const profile = await h.services.profile.get(p1);
    assert.equal(profile.reliability.ratingCount, 1);
    assert.equal(profile.completedCollaborations, 1);
    // (10 * 0.75 + (4-1)/4) / 11
    assert.ok(Math.abs(profile.reliability.score - (7.5 + 0.75) / 11) < 1e-12);
  });

  it("a partner who withdraws after accepting loses reliability and the order reopens", async () => {
    const { h, req, p1, order, run } = await setup();
    const c = await h.services.collaborations.sendRequest(req, order.id, { partnerId: p1.entrepreneurId, runId: run.runId, message: "" });
    await h.services.collaborations.accept(p1, c.id);
    const cancelled = await h.services.collaborations.cancel(p1, c.id);
    assert.equal(cancelled.status, "cancelled");
    assert.equal(cancelled.cancelledBy, "partner");
    assert.equal((await h.services.orders.get(req, order.id)).status, "open");
    const profile = await h.services.profile.get(p1);
    assert.equal(profile.committedUnits, 0);
    assert.equal(profile.reliability.ratingCount, 1);
    assert.ok(profile.reliability.score < 0.75); // one 1-star outcome pulls below the prior
  });

  it("a pending request can be cancelled by the requester but not by the partner", async () => {
    const { h, req, p1, order, run } = await setup();
    const c = await h.services.collaborations.sendRequest(req, order.id, { partnerId: p1.entrepreneurId, runId: run.runId, message: "" });
    await assert.rejects(() => h.services.collaborations.cancel(p1, c.id), status(409));
    assert.equal((await h.services.collaborations.cancel(req, c.id)).cancelledBy, "requester");
  });

  it("lists by role and hides collaborations from non-parties", async () => {
    const { h, req, p1, p2, order, run } = await setup();
    await h.services.collaborations.sendRequest(req, order.id, { partnerId: p1.entrepreneurId, runId: run.runId, message: "" });
    assert.equal((await h.services.collaborations.list(req, "requester")).length, 1);
    assert.equal((await h.services.collaborations.list(req, "partner")).length, 0);
    assert.equal((await h.services.collaborations.list(p1, "partner")).length, 1);
    assert.equal((await h.services.collaborations.list(p2, "all")).length, 0);
    const dto = (await h.services.collaborations.list(p1, "partner"))[0]!;
    assert.equal(dto.role, "partner");
    assert.equal(dto.counterpart.businessName, "Meera Kitchen");
    assert.deepEqual(Object.keys(dto.counterpart).sort(), ["businessName", "city", "entrepreneurId", "isSynthetic", "ownerName", "reliability"]); // no coordinates or email
  });
});

describe("analytics (paper Eqs. 14-16 from real records)", () => {
  it("computes acceptance rate, average distance and matching time", async () => {
    const h = createHarness();
    const req = await makeUser(h, "Meera", { capacity: 40 });
    const p1 = await makeUser(h, "P1", { lat: GUNTUR.lat + km(2) });
    const p2 = await makeUser(h, "P2", { lat: GUNTUR.lat + km(4) });
    const empty = await h.services.analytics.summary(req);
    assert.equal(empty.acceptanceRate, null);
    assert.equal(empty.averageCollaborationDistanceKm, null);
    assert.equal(empty.averageMatchingTimeMs, null);

    const o1 = await h.services.orders.create(req, orderInput());
    const run1 = await h.services.recommendations.run(req, o1.id);
    const a = await h.services.collaborations.sendRequest(req, o1.id, { partnerId: p1.entrepreneurId, runId: run1.runId, message: "" });
    await h.services.collaborations.reject(p1, a.id);
    const b = await h.services.collaborations.sendRequest(req, o1.id, { partnerId: p2.entrepreneurId, runId: run1.runId, message: "" });
    await h.services.collaborations.accept(p2, b.id);
    await h.services.collaborations.complete(req, b.id);

    const s = await h.services.analytics.summary(req);
    assert.equal(s.requestsSent.total, 2);
    assert.equal(s.requestsSent.accepted, 1);
    assert.equal(s.requestsSent.rejected, 1);
    assert.equal(s.acceptanceRate, 50);
    assert.equal(s.averageCollaborationDistanceKm, 4);
    assert.ok(s.averageMatchingTimeMs !== null && s.averageMatchingTimeMs >= 0);
    assert.equal(s.unitsOutsourced, 60);
    assert.equal(s.orders.fulfilled, 1);

    const partnerSide = await h.services.analytics.summary(p2);
    assert.equal(partnerSide.requestsReceived.completed, 1);
    assert.equal(partnerSide.unitsFulfilledAsPartner, 60);
  });
});
