import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { FACTOR_KEYS, planOrderSplit, ValidationError } from "../src";
import { GUNTUR, H, T0, makeCandidate, makeRequirement, offsetKm } from "./fixtures";

describe("planOrderSplit (multi-partner allocation)", () => {
  it("returns COLLABORATION_NOT_REQUIRED when target or excess is 0", () => {
    const r = planOrderSplit(makeRequirement({ demand: 30, ownCapacity: 40 }), [makeCandidate("a")]);
    assert.equal(r.status, "COLLABORATION_NOT_REQUIRED");
    assert.equal(r.allocations.length, 0);
  });

  it("allocates across one, two, or three partners in deterministic ranking order without exceeding capacity", () => {
    // excess = 100
    const req = makeRequirement({ demand: 140, ownCapacity: 40 });

    // One partner covers all 100
    const one = planOrderSplit(req, [makeCandidate("big", { availableCapacity: 120 })]);
    assert.equal(one.status, "FULL_ALLOCATION");
    assert.equal(one.allocations.length, 1);
    assert.equal(one.allocations[0]!.allocatedUnits, 100);
    assert.equal(one.remainingUnits, 0);

    // Two partners cover 100 (70 + 30)
    const two = planOrderSplit(req, [
      makeCandidate("p1", { availableCapacity: 70, reliability: 0.9 }),
      makeCandidate("p2", { availableCapacity: 50, reliability: 0.8 }),
    ]);
    assert.equal(two.status, "FULL_ALLOCATION");
    assert.deepEqual(
      two.allocations.map((a) => [a.candidateId, a.allocatedUnits]),
      [["p1", 70], ["p2", 30]],
    );
    assert.equal(two.allocatedUnits, 100);
    assert.equal(two.remainingUnits, 0);

    // Three partners cover 100 (40 + 35 + 25), leaving a 4th unallocated
    const three = planOrderSplit(req, [
      makeCandidate("a", { availableCapacity: 40, reliability: 0.95 }),
      makeCandidate("b", { availableCapacity: 35, reliability: 0.85 }),
      makeCandidate("c", { availableCapacity: 30, reliability: 0.75 }),
      makeCandidate("d", { availableCapacity: 50, reliability: 0.5 }),
    ]);
    assert.equal(three.status, "FULL_ALLOCATION");
    assert.deepEqual(
      three.allocations.map((a) => [a.candidateId, a.allocatedUnits]),
      [["a", 40], ["b", 35], ["c", 25]],
    );
    for (const a of three.allocations) {
      assert.ok(a.allocatedUnits <= a.availableCapacity);
      const sum = FACTOR_KEYS.reduce((s, k) => s + a.contributions[k], 0);
      assert.ok(Math.abs(sum - a.score) < 1e-12);
    }
  });

  it("reports PARTIAL_ALLOCATION with shortfallReason when combined capacity is insufficient", () => {
    const req = makeRequirement({ demand: 140, ownCapacity: 40 }); // excess 100
    const r = planOrderSplit(req, [
      makeCandidate("a", { availableCapacity: 35 }),
      makeCandidate("b", { availableCapacity: 25 }),
    ]);
    assert.equal(r.status, "PARTIAL_ALLOCATION");
    assert.equal(r.allocatedUnits, 60);
    assert.equal(r.remainingUnits, 40);
    assert.equal(r.totalEligibleCapacity, 60);
    assert.ok(r.shortfallReason && r.shortfallReason.includes("40 units remain unallocated"));
  });

  it("excludes ineligible candidates (skills, availability, location, workload, zero capacity, excluded IDs)", () => {
    const req = makeRequirement({ demand: 100, ownCapacity: 40 }); // excess 60
    const r = planOrderSplit(
      req,
      [
        makeCandidate("wrong-skill", { skills: ["pickles"], availableCapacity: 100 }),
        makeCandidate("unavail", { availability: [{ start: T0, end: T0 + 2 * H }], availableCapacity: 100 }),
        makeCandidate("too-far", { location: offsetKm(GUNTUR, 25), availableCapacity: 100 }),
        makeCandidate("overloaded", { workloadRatio: 0.95, availableCapacity: 100 }),
        makeCandidate("zero-cap", { availableCapacity: 0 }),
        makeCandidate("already-assigned", { availableCapacity: 60 }),
        makeCandidate("valid", { availableCapacity: 40 }),
      ],
      { excludeCandidateIds: ["already-assigned"] },
    );
    assert.equal(r.status, "PARTIAL_ALLOCATION");
    assert.deepEqual(r.allocations.map((a) => a.candidateId), ["valid"]);
    assert.equal(r.diagnostics.evaluated, 6); // excluded already-assigned before evaluation
    assert.equal(r.diagnostics.feasible, 1);
    assert.equal(r.diagnostics.rejectedByReason.SKILLS, 1);
    assert.equal(r.diagnostics.rejectedByReason.LOCATION, 1);
    assert.equal(r.diagnostics.rejectedByReason.WORKLOAD, 1);
    assert.equal(r.diagnostics.rejectedByReason.CAPACITY, 1);
  });

  it("supports reallocating remaining units via targetUnits", () => {
    const r = planOrderSplit(
      makeRequirement({ demand: 140, ownCapacity: 40 }),
      [makeCandidate("backup", { availableCapacity: 50 })],
      { targetUnits: 30 },
    );
    assert.equal(r.status, "FULL_ALLOCATION");
    assert.equal(r.targetUnits, 30);
    assert.equal(r.allocatedUnits, 30);
    assert.equal(r.remainingUnits, 0);
  });

  it("returns NO_SUITABLE_COLLABORATOR when no candidates qualify", () => {
    const r = planOrderSplit(makeRequirement(), [makeCandidate("far", { location: offsetKm(GUNTUR, 30) })]);
    assert.equal(r.status, "NO_SUITABLE_COLLABORATOR");
    assert.equal(r.allocatedUnits, 0);
    assert.equal(r.remainingUnits, 60);
    assert.ok(r.shortfallReason);
  });

  it("validates targetUnits and minSplitUnits", () => {
    assert.throws(() => planOrderSplit(makeRequirement(), [], { targetUnits: -1 }), ValidationError);
    assert.throws(() => planOrderSplit(makeRequirement(), [], { minSplitUnits: 0 }), ValidationError);
  });
});
