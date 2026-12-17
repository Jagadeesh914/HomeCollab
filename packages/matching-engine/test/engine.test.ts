import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { FACTOR_KEYS, matchCollaborators, ValidationError } from "../src";
import { H, T0, GUNTUR, makeCandidate, makeRequirement, offsetKm, permutations } from "./fixtures";

const close = (a: number, b: number, eps = 1e-3) => assert.ok(Math.abs(a - b) <= eps, `${a} !~ ${b}`);

describe("matchCollaborators (Algorithm 1, single-partner)", () => {
  it("returns COLLABORATION_NOT_REQUIRED when D <= C", () => {
    const r = matchCollaborators(makeRequirement({ demand: 30, ownCapacity: 40 }), [makeCandidate("a")]);
    assert.equal(r.status, "COLLABORATION_NOT_REQUIRED");
    assert.equal(r.excessWorkload, 0);
    assert.equal(r.ranked.length, 0);
  });

  it("returns NO_SUITABLE_COLLABORATOR with reasons when nobody is feasible", () => {
    const r = matchCollaborators(makeRequirement(), [makeCandidate("a", { availableCapacity: 5 }), makeCandidate("b", { workloadRatio: 1 })]);
    assert.equal(r.status, "NO_SUITABLE_COLLABORATOR");
    assert.equal(r.excessWorkload, 60);
    assert.equal(r.diagnostics.feasible, 0);
    assert.equal(r.diagnostics.rejectedByReason.CAPACITY, 1);
    assert.equal(r.diagnostics.rejectedByReason.WORKLOAD, 1);
  });

  it("returns NO_SUITABLE_COLLABORATOR for an empty candidate list", () => {
    const r = matchCollaborators(makeRequirement(), []);
    assert.equal(r.status, "NO_SUITABLE_COLLABORATOR");
  });

  it("computes M_i = sum of weighted factors (hand-calculated example)", () => {
    // skill 1, capacity 1 - 60/(2*70) = 4/7, location 1-3/15 = 0.8, availability 1, reliability 0.8, experience 0.5
    // M = .30*1 + .25*(4/7) + .15*0.8 + .15*1 + .10*0.8 + .05*0.5 = 0.675 + 1/7
    const r = matchCollaborators(makeRequirement(), [makeCandidate("a")]);
    assert.equal(r.status, "RECOMMENDED");
    close(r.ranked[0]!.factors.capacity, 4 / 7);
    close(r.ranked[0]!.score, 0.675 + 1 / 7);
    close(r.ranked[0]!.factors.location, 0.8);
  });

  it("ranks feasible candidates with larger available capacity higher when other factors are equal", () => {
    const r = matchCollaborators(makeRequirement(), [
      makeCandidate("tight", { availableCapacity: 60 }),
      makeCandidate("abundant", { availableCapacity: 240 }),
      makeCandidate("headroom", { availableCapacity: 120 }),
    ]);
    assert.deepEqual(r.ranked.map((c) => c.candidateId), ["abundant", "headroom", "tight"]);
    close(r.ranked[0]!.factors.capacity, 0.875);
    close(r.ranked[1]!.factors.capacity, 0.75);
    close(r.ranked[2]!.factors.capacity, 0.5);
    close(r.ranked[0]!.contributions.capacity, 0.25 * 0.875);
    close(r.ranked[1]!.contributions.capacity, 0.25 * 0.75);
    close(r.ranked[2]!.contributions.capacity, 0.25 * 0.5);
  });

  it("contributions sum to the score and explanation shares sum to 1", () => {
    const r = matchCollaborators(makeRequirement(), [makeCandidate("a"), makeCandidate("b", { reliability: 0.3 })]);
    for (const c of r.ranked) {
      const sum = FACTOR_KEYS.reduce((s, k) => s + c.contributions[k], 0);
      close(sum, c.score, 1e-12);
      close(c.explanation.factors.reduce((s, f) => s + f.share, 0), 1, 1e-12);
    }
  });

  it("ranks in descending score order with ranks 1..n", () => {
    const r = matchCollaborators(makeRequirement(), [
      makeCandidate("low", { reliability: 0.2, experience: 0.1 }),
      makeCandidate("high", { reliability: 0.95, experience: 0.9 }),
      makeCandidate("mid", { reliability: 0.6, experience: 0.4 }),
    ]);
    assert.deepEqual(r.ranked.map((c) => c.candidateId), ["high", "mid", "low"]);
    assert.deepEqual(r.ranked.map((c) => c.rank), [1, 2, 3]);
  });

  it("is independent of input order (deterministic ranking)", () => {
    const cands = [
      makeCandidate("a", { reliability: 0.9 }),
      makeCandidate("b", { reliability: 0.7, location: offsetKm(GUNTUR, 6) }),
      makeCandidate("c", { reliability: 0.7, location: offsetKm(GUNTUR, 6) }), // identical to b
      makeCandidate("d", { reliability: 0.5, experience: 0.9 }),
    ];
    const expected = matchCollaborators(makeRequirement(), cands).ranked.map((c) => c.candidateId);
    for (const perm of permutations(cands, 25)) {
      assert.deepEqual(matchCollaborators(makeRequirement(), perm).ranked.map((c) => c.candidateId), expected);
    }
  });

  it("breaks exact ties deterministically", () => {
    const cands = ["x", "y", "z"].map((id) => makeCandidate(id));
    const a = matchCollaborators(makeRequirement(), cands).ranked.map((c) => c.candidateId);
    const b = matchCollaborators(makeRequirement(), [...cands].reverse()).ranked.map((c) => c.candidateId);
    assert.deepEqual(a, b);
    assert.equal(new Set(a).size, 3);
  });

  it("topK limits the ranked list but diagnostics still count everyone", () => {
    const cands = ["a", "b", "c", "d"].map((id, i) => makeCandidate(id, { reliability: 0.9 - i * 0.1 }));
    const r = matchCollaborators(makeRequirement(), cands, { topK: 2 });
    assert.equal(r.ranked.length, 2);
    assert.equal(r.diagnostics.feasible, 4);
  });

  it("keeps rejected candidates with their reasons", () => {
    const r = matchCollaborators(makeRequirement(), [makeCandidate("ok"), makeCandidate("busy", { workloadRatio: 0.99 })]);
    assert.equal(r.rejected.length, 1);
    assert.deepEqual(r.rejected[0]!.reasons, ["WORKLOAD"]);
  });

  it("explanation: summary, strongest/weakest and capacity flag only under partial capacity", () => {
    const r = matchCollaborators(makeRequirement(), [makeCandidate("p", { availableCapacity: 30, ratingCount: 0 })], {
      config: { feasibility: { minCapacityFraction: 0.5 } },
    });
    const e = r.ranked[0]!.explanation;
    assert.match(e.summary, /^Match score \d+\.\d%/);
    assert.equal(e.strongest, "skill");
    assert.ok(e.flags.some((f) => f.startsWith("Covers 50%")));
    assert.ok(e.flags.includes("No rating history yet"));

    const full = matchCollaborators(makeRequirement(), [makeCandidate("f", { availableCapacity: 60 })]);
    assert.ok(!full.ranked[0]!.explanation.flags.some((f) => f.startsWith("Covers ")));
  });

  it("does not mutate its inputs", () => {
    const req = makeRequirement();
    const cands = [makeCandidate("a"), makeCandidate("b")];
    const before = JSON.stringify([req, cands]);
    matchCollaborators(req, cands);
    assert.equal(JSON.stringify([req, cands]), before);
  });
});

describe("input validation", () => {
  it("rejects invalid requirements with every issue listed", () => {
    try {
      matchCollaborators(makeRequirement({ demand: -1, requiredSkills: [], window: { start: T0, end: T0 } }), []);
      assert.fail("should throw");
    } catch (e) {
      assert.ok(e instanceof ValidationError);
      assert.equal(e.issues.length, 3);
    }
  });
  it("rejects out-of-range candidate values and duplicate IDs", () => {
    assert.throws(() => matchCollaborators(makeRequirement(), [makeCandidate("a", { reliability: 1.2 })]), ValidationError);
    assert.throws(() => matchCollaborators(makeRequirement(), [makeCandidate("a"), makeCandidate("a")]), /duplicate candidate id/);
    assert.throws(() => matchCollaborators(makeRequirement(), [makeCandidate("a", { availability: [{ start: T0 + H, end: T0 }] })]), ValidationError);
  });
  it("validates custom config", () => {
    assert.throws(() => matchCollaborators(makeRequirement(), [makeCandidate("a")], { config: { weights: { skill: 0.9 } } }), ValidationError);
  });
});
