/**
 * Behavioural scenarios modelled on Table 4 of the presented paper (S1-S7).
 * They check how the ENGINE behaves on small hand-built synthetic cases.
 * They are NOT a performance evaluation and do not reproduce Table 5.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { matchCollaborators } from "../src";
import { GUNTUR, makeCandidate, makeRequirement, offsetKm } from "./fixtures";

describe("paper scenarios (behavioural checks)", () => {
  it("S1 low demand with several feasible candidates: all ranked", () => {
    const r = matchCollaborators(makeRequirement({ demand: 50, ownCapacity: 40 }), ["a", "b", "c"].map((id, i) => makeCandidate(id, { reliability: 0.9 - i * 0.2 })));
    assert.equal(r.excessWorkload, 10);
    assert.equal(r.ranked.length, 3);
  });

  it("S2 moderate demand: the best overall candidate is first", () => {
    const r = matchCollaborators(makeRequirement(), [
      makeCandidate("far", { location: offsetKm(GUNTUR, 12), reliability: 0.5 }),
      makeCandidate("best", { location: offsetKm(GUNTUR, 1), reliability: 0.9, experience: 0.6 }),
      makeCandidate("mid", { location: offsetKm(GUNTUR, 8), reliability: 0.6 }),
    ]);
    assert.equal(r.ranked[0]!.candidateId, "best");
  });

  it("S3 high demand with limited feasible candidates: only the one with enough capacity", () => {
    const r = matchCollaborators(makeRequirement({ demand: 130, ownCapacity: 40 }), [
      makeCandidate("big", { availableCapacity: 100 }),
      makeCandidate("m1", { availableCapacity: 50 }),
      makeCandidate("m2", { availableCapacity: 60 }),
      makeCandidate("m3", { availableCapacity: 20 }),
    ]);
    assert.equal(r.excessWorkload, 90);
    assert.deepEqual(r.ranked.map((c) => c.candidateId), ["big"]);
    assert.equal(r.diagnostics.rejectedByReason.CAPACITY, 3);
  });

  it("S4 extreme demand: no feasible candidate, no forced recommendation", () => {
    const r = matchCollaborators(makeRequirement({ demand: 1000 }), [makeCandidate("a"), makeCandidate("b")]);
    assert.equal(r.status, "NO_SUITABLE_COLLABORATOR");
    assert.equal(r.ranked.length, 0);
  });

  it("S5 similar location, different capacity: larger capacity ranks higher (partial and full coverage)", () => {
    const partial = matchCollaborators(
      makeRequirement(),
      [makeCandidate("half", { availableCapacity: 30 }), makeCandidate("full", { availableCapacity: 60 })],
      { config: { feasibility: { minCapacityFraction: 0.5 } } },
    );
    assert.deepEqual(partial.ranked.map((c) => c.candidateId), ["full", "half"]);
    assert.ok(Math.abs(partial.ranked[0]!.score - partial.ranked[1]!.score - 0.0625) < 1e-9); // 0.25 * (0.5 - 0.25)

    const full = matchCollaborators(
      makeRequirement(),
      [makeCandidate("tight", { availableCapacity: 60 }), makeCandidate("roomy", { availableCapacity: 120 })],
    );
    assert.deepEqual(full.ranked.map((c) => c.candidateId), ["roomy", "tight"]);
    assert.ok(Math.abs(full.ranked[0]!.score - full.ranked[1]!.score - 0.0625) < 1e-9); // 0.25 * (0.75 - 0.5)
  });

  it("S6 strong candidate unavailable: excluded before ranking, weaker feasible one recommended", () => {
    const r = matchCollaborators(makeRequirement(), [
      makeCandidate("star", { reliability: 1, experience: 1, availability: [] }),
      makeCandidate("ok"),
    ]);
    assert.deepEqual(r.ranked.map((c) => c.candidateId), ["ok"]);
    assert.ok(r.rejected[0]!.reasons.includes("AVAILABILITY"));
  });

  it("S7 nearby overloaded vs farther feasible: feasibility comes before ranking", () => {
    const near = makeCandidate("near", { location: offsetKm(GUNTUR, 1), workloadRatio: 0.95 });
    const far = makeCandidate("far", { location: offsetKm(GUNTUR, 10) });
    const strict = matchCollaborators(makeRequirement(), [near, far]);
    assert.deepEqual(strict.ranked.map((c) => c.candidateId), ["far"]);
    // Control: if the workload constraint is relaxed, the nearby candidate wins on score.
    const relaxed = matchCollaborators(makeRequirement(), [near, far], { config: { feasibility: { maxWorkloadRatio: 1 } } });
    assert.equal(relaxed.ranked[0]!.candidateId, "near");
  });
});
