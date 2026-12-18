import { BENCHMARK_SCENARIOS } from "./benchmark";
import { evaluateScenarios, type EvaluationMethod } from "./evaluation";

const METHODS: readonly EvaluationMethod[] = ["proposed", "skill-only", "nearest", "random-eligible"];

console.log("HomeCollab Synthetic Benchmark Evaluation (20 curated scenarios)");
console.log("NOTE: These are synthetic benchmark measurements, NOT the paper's historical 82% / 90% prototype results.\n");

for (const method of METHODS) {
  const summary = evaluateScenarios(BENCHMARK_SCENARIOS, { method, seed: 2026 });
  console.log(
    `${method.padEnd(16)} | Scenarios: ${summary.totalScenarios} | Top-1: ${summary.correctTop1}/${summary.totalScenarios} (${summary.top1Accuracy.toFixed(1)}%) | Top-3: ${summary.correctTop3}/${summary.totalScenarios} (${summary.top3Accuracy.toFixed(1)}%)`,
  );
}

const proposed = evaluateScenarios(BENCHMARK_SCENARIOS, { method: "proposed" });
console.log("\nScenario-level results (proposed):");
for (const r of proposed.scenarioResults) {
  console.log(
    `  ${r.scenarioId} [${r.category}] ${r.top1Correct ? "TOP1" : r.top3Correct ? "TOP3" : "MISS"} | status=${r.status} | top3=[${r.predictedTop3Ids.join(", ")}] | expected=[${r.expectNoMatch ? "NO_MATCH" : r.expectedSuitablePartnerIds.join(", ")}]`,
  );
}
