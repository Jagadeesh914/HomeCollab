import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  availabilityScore, capacityScore, haversineKm, locationScore, normalizeExperience,
  overlapMs, skillScore, smoothedReliability, smoothedReliabilityFromSums, ValidationError, resolveConfig, PAPER_WEIGHTS, FACTOR_KEYS,
} from "../src";
import { H } from "./fixtures";

const close = (a: number, b: number, eps = 1e-4) => assert.ok(Math.abs(a - b) <= eps, `${a} !~ ${b}`);

describe("paper weights (Table 2)", () => {
  it("sum to exactly 1 and match the paper", () => {
    const sum = FACTOR_KEYS.reduce((s, k) => s + PAPER_WEIGHTS[k], 0);
    close(sum, 1, 1e-12);
    assert.deepEqual(PAPER_WEIGHTS, { skill: 0.3, capacity: 0.25, location: 0.15, availability: 0.15, reliability: 0.1, experience: 0.05 });
  });
  it("config rejects weights that do not sum to 1", () => {
    assert.throws(() => resolveConfig({ weights: { skill: 0.5 } }), ValidationError);
  });
  it("config rejects out-of-range feasibility values", () => {
    assert.throws(() => resolveConfig({ feasibility: { minSkillCoverage: 0 } }), ValidationError);
  });
});

describe("factor scores (Eqs. 4-7)", () => {
  it("skill: fraction of required skills, case/space-insensitive", () => {
    close(skillScore(["a", "b", "c"], ["A ", "b"]), 2 / 3);
    assert.equal(skillScore(["a"], ["a", "x"]), 1);
    assert.equal(skillScore(["a"], []), 0);
    assert.throws(() => skillScore([], ["a"]), ValidationError);
  });
  it("capacity: headroom-aware score in [0, 1] across partial and full coverage", () => {
    assert.equal(capacityScore(0, 60), 0);
    close(capacityScore(30, 60), 0.25);
    close(capacityScore(40, 60), 1 / 3);
    assert.equal(capacityScore(60, 60), 0.5);
    close(capacityScore(90, 60), 2 / 3);
    assert.equal(capacityScore(120, 60), 0.75);
    close(capacityScore(180, 60), 5 / 6);
    assert.ok(capacityScore(180, 60) > capacityScore(120, 60));
    assert.ok(capacityScore(120, 60) > capacityScore(60, 60));
    assert.ok(capacityScore(10_000, 60) < 1);
    assert.throws(() => capacityScore(10, 0), ValidationError);
  });
  it("location: max(0, 1 - d/dmax)", () => {
    close(locationScore(3, 15), 0.8);
    assert.equal(locationScore(20, 15), 0);
    assert.equal(locationScore(0, 15), 1);
  });
  it("availability: min(T_overlap/T_req, 1)", () => {
    close(availabilityScore(9, 12), 0.75);
    assert.equal(availabilityScore(14, 12), 1);
  });
});

describe("geo and time helpers", () => {
  it("haversine: one degree of latitude is about 111.19 km", () => {
    close(haversineKm({ lat: 0, lng: 0 }, { lat: 1, lng: 0 }), 111.195, 0.01);
    assert.equal(haversineKm({ lat: 16, lng: 80 }, { lat: 16, lng: 80 }), 0);
  });
  it("overlap clips to the window and counts overlapping intervals once", () => {
    const window = { start: 2 * H, end: 11 * H };
    const total = overlapMs([{ start: 0, end: 4 * H }, { start: 3 * H, end: 6 * H }, { start: 10 * H, end: 12 * H }], window);
    assert.equal(total, 5 * H); // [2,6] = 4h, [10,11] = 1h
    assert.equal(overlapMs([], window), 0);
  });
});

describe("reliability and experience helpers", () => {
  it("smoothed reliability: cold start returns the prior mean", () => {
    assert.equal(smoothedReliability([]), 0.75);
  });
  it("one 5-star rating is pulled toward the prior", () => {
    close(smoothedReliability([5]), 8.5 / 11);
  });
  it("many consistent ratings outweigh the prior; experienced beats newcomer", () => {
    const experienced = [...Array(30).fill(5), ...Array(20).fill(4)]; // mean 4.6 stars
    close(smoothedReliability(experienced), 0.875);
    assert.ok(smoothedReliability(experienced) > smoothedReliability([5]));
  });
  it("aggregate form matches the list form", () => {
    const stars = [5, 4, 4, 3, 5, 5, 2];
    close(smoothedReliabilityFromSums(stars.length, stars.reduce((a, b) => a + b, 0)), smoothedReliability(stars), 1e-12);
    assert.equal(smoothedReliabilityFromSums(0, 0), 0.75);
    assert.throws(() => smoothedReliabilityFromSums(2, 11), RangeError);
  });
  it("rejects ratings outside 1-5", () => {
    assert.throws(() => smoothedReliability([6]), RangeError);
  });
  it("experience: 0 -> 0, saturation -> 1, 20 orders -> about 0.774", () => {
    assert.equal(normalizeExperience(0), 0);
    assert.equal(normalizeExperience(50), 1);
    assert.equal(normalizeExperience(500), 1);
    close(normalizeExperience(20), 0.7743, 1e-3);
  });
});
