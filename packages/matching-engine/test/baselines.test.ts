import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { matchCollaborators, rankWithBaseline, mulberry32 } from "../src";
import { GUNTUR, makeCandidate, makeRequirement, offsetKm } from "./fixtures";

const cands = [
  makeCandidate("a", { location: offsetKm(GUNTUR, 2), skills: ["cake baking", "decoration"], reliability: 0.6 }),
  makeCandidate("b", { location: offsetKm(GUNTUR, 9), reliability: 0.95 }),
  makeCandidate("c", { location: offsetKm(GUNTUR, 5), skills: ["cake baking", "eggless"], reliability: 0.8 }),
  makeCandidate("d", { location: offsetKm(GUNTUR, 14), reliability: 0.9 }),
];

describe("baseline methods (paper Section 6.2)", () => {
  it("all methods rank exactly the same feasible set as the engine", () => {
    const expected = matchCollaborators(makeRequirement(), cands).ranked.map((c) => c.candidateId).sort();
    for (const m of ["random-eligible", "nearest", "skill-only"] as const) {
      assert.deepEqual([...rankWithBaseline(m, makeRequirement(), cands)].sort(), expected, m);
    }
  });
  it("nearest puts the closest candidate first", () => {
    assert.equal(rankWithBaseline("nearest", makeRequirement(), cands)[0], "a");
  });
  it("skill-only puts a full-skill candidate first (ties broken deterministically)", () => {
    const first = rankWithBaseline("skill-only", makeRequirement(), cands)[0]!;
    assert.ok(["b", "d"].includes(first));
    assert.equal(rankWithBaseline("skill-only", makeRequirement(), [...cands].reverse())[0], first);
  });
  it("random-eligible is reproducible for a seed and independent of input order", () => {
    const one = rankWithBaseline("random-eligible", makeRequirement(), cands, { seed: 7 });
    assert.deepEqual(rankWithBaseline("random-eligible", makeRequirement(), cands, { seed: 7 }), one);
    assert.deepEqual(rankWithBaseline("random-eligible", makeRequirement(), [...cands].reverse(), { seed: 7 }), one);
  });
  it("returns an empty list when no collaboration is needed", () => {
    assert.deepEqual(rankWithBaseline("nearest", makeRequirement({ demand: 10 }), cands), []);
  });
  it("seeded PRNG is deterministic and within [0,1)", () => {
    const r1 = mulberry32(42), r2 = mulberry32(42);
    for (let i = 0; i < 20; i++) {
      const v = r1();
      assert.equal(v, r2());
      assert.ok(v >= 0 && v < 1);
    }
  });
});
