import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  BENCHMARK_SCENARIOS,
  evaluateScenarios,
  validateEvaluationDataset,
  ValidationError,
  type EvaluationScenario,
} from "../src";
import { GUNTUR, makeCandidate, makeRequirement, offsetKm } from "./fixtures";

function scenario(o: Partial<EvaluationScenario> = {}): EvaluationScenario {
  return {
    id: "S1",
    title: "Basic scenario",
    category: "normal",
    requirement: makeRequirement(),
    candidates: [makeCandidate("a"), makeCandidate("b", { reliability: 0.5 })],
    expectedSuitablePartnerIds: ["a"],
    rationale: "a has higher reliability with identical other factors.",
    ...o,
  };
}

describe("Top-1 and Top-3 evaluation framework", () => {
  it("handles zero evaluated scenarios cleanly", () => {
    const out = evaluateScenarios([]);
    assert.equal(out.totalScenarios, 0);
    assert.equal(out.correctTop1, 0);
    assert.equal(out.correctTop3, 0);
    assert.equal(out.top1Accuracy, 0);
    assert.equal(out.top3Accuracy, 0);
    assert.deepEqual(out.scenarioResults, []);
  });

  it("scores correct Top-1, Top-3-only, incorrect ranking, ties, and no-match accurately", () => {
    const sTop1 = scenario({ id: "T1" });
    const sTop3Only = scenario({
      id: "T2",
      candidates: [
        makeCandidate("top", { reliability: 0.95 }),
        makeCandidate("second", { reliability: 0.85 }),
        makeCandidate("third", { reliability: 0.75 }),
        makeCandidate("fourth", { reliability: 0.65 }),
      ],
      expectedSuitablePartnerIds: ["second"],
    });
    const sMiss = scenario({
      id: "T3",
      candidates: [
        makeCandidate("c1", { reliability: 0.95 }),
        makeCandidate("c2", { reliability: 0.85 }),
        makeCandidate("c3", { reliability: 0.75 }),
        makeCandidate("c4", { reliability: 0.55 }),
      ],
      expectedSuitablePartnerIds: ["c4"],
    });
    const sTie = scenario({
      id: "T4",
      category: "tie",
      candidates: [
        makeCandidate("x", { reliability: 0.9 }),
        makeCandidate("y", { reliability: 0.9 }),
        makeCandidate("z", { reliability: 0.4 }),
      ],
      expectedSuitablePartnerIds: ["x", "y"],
    });
    const sNoMatch = scenario({
      id: "T5",
      category: "no_match",
      candidates: [makeCandidate("far", { location: offsetKm(GUNTUR, 40) })],
      expectedSuitablePartnerIds: [],
      expectNoMatch: true,
    });

    const summary = evaluateScenarios([sTop1, sTop3Only, sMiss, sTie, sNoMatch]);
    assert.equal(summary.totalScenarios, 5);
    assert.equal(summary.correctTop1, 3); // T1, T4, T5
    assert.equal(summary.correctTop3, 4); // T1, T2, T4, T5
    assert.equal(summary.top1Accuracy, 60);
    assert.equal(summary.top3Accuracy, 80);
  });

  it("produces deterministic, reproducible results across runs and baselines", () => {
    const first = evaluateScenarios(BENCHMARK_SCENARIOS, { method: "proposed" });
    const second = evaluateScenarios(BENCHMARK_SCENARIOS, { method: "proposed" });
    assert.equal(first.top1Accuracy, second.top1Accuracy);
    assert.equal(first.top3Accuracy, second.top3Accuracy);
    assert.deepEqual(
      first.scenarioResults.map((r) => [r.scenarioId, r.predictedTop3Ids, r.top1Correct, r.top3Correct]),
      second.scenarioResults.map((r) => [r.scenarioId, r.predictedTop3Ids, r.top1Correct, r.top3Correct]),
    );

    const randA = evaluateScenarios(BENCHMARK_SCENARIOS, { method: "random-eligible", seed: 42 });
    const randB = evaluateScenarios(BENCHMARK_SCENARIOS, { method: "random-eligible", seed: 42 });
    assert.equal(randA.top1Accuracy, randB.top1Accuracy);
    assert.deepEqual(
      randA.scenarioResults.map((r) => r.predictedTop3Ids),
      randB.scenarioResults.map((r) => r.predictedTop3Ids),
    );
  });

  it("rejects invalid evaluation datasets", () => {
    assert.throws(() => validateEvaluationDataset([scenario({ id: "dup" }), scenario({ id: "dup" })]), ValidationError);
    assert.throws(() => validateEvaluationDataset([scenario({ expectedSuitablePartnerIds: [] })]), ValidationError);
    assert.throws(() => validateEvaluationDataset([scenario({ expectNoMatch: true, expectedSuitablePartnerIds: ["a"] })]), ValidationError);
    assert.throws(() => validateEvaluationDataset([scenario({ expectedSuitablePartnerIds: ["missing"] })]), ValidationError);
  });
});
