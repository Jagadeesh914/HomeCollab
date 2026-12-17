import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_CONFIG, evaluateFeasibility, type FeasibilityContext } from "../src";
import { H, T0, GUNTUR, makeCandidate, makeRequirement, offsetKm } from "./fixtures";

function ctx(reqOverrides = {}): FeasibilityContext {
  const requirement = makeRequirement(reqOverrides);
  return {
    requirement,
    excess: Math.max(0, requirement.demand - requirement.ownCapacity),
    maxDistanceKm: requirement.maxDistanceKm ?? 15,
    requiredHours: (requirement.window.end - requirement.window.start) / H,
    config: DEFAULT_CONFIG.feasibility,
  };
}

describe("feasibility filtering (Eqs. 2-3)", () => {
  it("accepts a candidate that satisfies every constraint", () => {
    const out = evaluateFeasibility(makeCandidate("ok"), ctx());
    assert.equal(out.feasible, true);
    assert.deepEqual(out.reasons, []);
  });
  it("CAPACITY: below excess fails, exactly equal passes", () => {
    assert.deepEqual(evaluateFeasibility(makeCandidate("c", { availableCapacity: 59 }), ctx()).reasons, ["CAPACITY"]);
    assert.equal(evaluateFeasibility(makeCandidate("c", { availableCapacity: 60 }), ctx()).feasible, true);
  });
  it("WORKLOAD: above the maximum ratio fails", () => {
    assert.deepEqual(evaluateFeasibility(makeCandidate("w", { workloadRatio: 0.95 }), ctx()).reasons, ["WORKLOAD"]);
  });
  it("SKILLS: coverage below the minimum fails", () => {
    assert.deepEqual(evaluateFeasibility(makeCandidate("s", { skills: ["cake baking"] }), ctx()).reasons, ["SKILLS"]);
  });
  it("AVAILABILITY: too little of the window fails (and reports preparation time too when short)", () => {
    const c = makeCandidate("a", { availability: [{ start: T0, end: T0 + 4 * H }] });
    assert.deepEqual(evaluateFeasibility(c, ctx()).reasons, ["AVAILABILITY", "PREPARATION_TIME"]);
  });
  it("PREPARATION_TIME: enough window share but fewer hours than the work needs", () => {
    const c = makeCandidate("p", { availability: [{ start: T0, end: T0 + 7 * H }] }); // 58% of 12h
    assert.deepEqual(evaluateFeasibility(c, ctx({ preparationHours: 8 })).reasons, ["PREPARATION_TIME"]);
  });
  it("LOCATION: beyond d_max fails", () => {
    const c = makeCandidate("l", { location: offsetKm(GUNTUR, 20) });
    assert.deepEqual(evaluateFeasibility(c, ctx()).reasons, ["LOCATION"]);
  });
  it("SELF: the requester is never their own partner", () => {
    assert.deepEqual(evaluateFeasibility(makeCandidate("requester"), ctx()).reasons, ["SELF"]);
  });
  it("reports every failing constraint, not just the first", () => {
    const c = makeCandidate("multi", { availableCapacity: 1, workloadRatio: 0.99, location: offsetKm(GUNTUR, 40) });
    assert.deepEqual(evaluateFeasibility(c, ctx()).reasons, ["CAPACITY", "WORKLOAD", "LOCATION"]);
  });
});
