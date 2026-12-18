import { rankWithBaseline, type BaselineMethod } from "./baselines";
import { matchCollaborators, type MatchOptions } from "./engine";
import { ValidationError } from "./errors";
import type { CandidateProfile, CollaborationRequirement, MatchStatus } from "./types";

export type EvaluationMethod = "proposed" | BaselineMethod;

export interface EvaluationScenario {
  id: string;
  title: string;
  category:
    | "normal"
    | "capacity"
    | "skill"
    | "location"
    | "availability"
    | "reliability"
    | "tie"
    | "no_match";
  requirement: CollaborationRequirement;
  candidates: readonly CandidateProfile[];
  /** Independent domain-expert ground truth IDs. Empty iff `expectNoMatch` is true. */
  expectedSuitablePartnerIds: readonly string[];
  expectNoMatch?: boolean;
  rationale: string;
}

export interface ScenarioEvaluationResult {
  scenarioId: string;
  title: string;
  category: EvaluationScenario["category"];
  status: MatchStatus;
  predictedTop3Ids: string[];
  expectedSuitablePartnerIds: string[];
  expectNoMatch: boolean;
  top1Correct: boolean;
  top3Correct: boolean;
  durationMs: number;
}

export interface EvaluationSummary {
  method: EvaluationMethod;
  totalScenarios: number;
  correctTop1: number;
  correctTop3: number;
  /** Paper Eq. 12: (correctTop1 / totalScenarios) * 100. */
  top1Accuracy: number;
  /** Paper Eq. 13: (correctTop3 / totalScenarios) * 100. */
  top3Accuracy: number;
  scenarioResults: ScenarioEvaluationResult[];
}

export function validateEvaluationDataset(scenarios: readonly EvaluationScenario[]): void {
  const issues: string[] = [];
  const seenIds = new Set<string>();
  for (const s of scenarios) {
    if (!s.id || !s.id.trim()) issues.push("scenario.id is required");
    else if (seenIds.has(s.id)) issues.push(`duplicate scenario id: ${s.id}`);
    seenIds.add(s.id);
    if (!s.title || !s.title.trim()) issues.push(`scenario[${s.id}].title is required`);
    if (!s.rationale || !s.rationale.trim()) issues.push(`scenario[${s.id}].rationale is required`);

    const expectNoMatch = Boolean(s.expectNoMatch);
    if (expectNoMatch && s.expectedSuitablePartnerIds.length > 0) {
      issues.push(`scenario[${s.id}]: expectNoMatch cannot have expectedSuitablePartnerIds`);
    }
    if (!expectNoMatch && s.expectedSuitablePartnerIds.length === 0) {
      issues.push(`scenario[${s.id}]: expectedSuitablePartnerIds must not be empty unless expectNoMatch is true`);
    }
    const candIds = new Set(s.candidates.map((c) => c.id));
    for (const expId of s.expectedSuitablePartnerIds) {
      if (!candIds.has(expId)) {
        issues.push(`scenario[${s.id}]: expectedSuitablePartnerIds references unknown candidate ${expId}`);
      }
    }
  }
  if (issues.length > 0) throw new ValidationError(issues);
}

/**
 * Evaluates a selection method across an independent ground-truth scenario dataset.
 * Computes Top-1 (Eq. 12) and Top-3 (Eq. 13) deterministically.
 */
export function evaluateScenarios(
  scenarios: readonly EvaluationScenario[],
  options: { method?: EvaluationMethod; matchOptions?: MatchOptions; seed?: number } = {},
): EvaluationSummary {
  validateEvaluationDataset(scenarios);
  const method: EvaluationMethod = options.method ?? "proposed";

  if (scenarios.length === 0) {
    return {
      method,
      totalScenarios: 0,
      correctTop1: 0,
      correctTop3: 0,
      top1Accuracy: 0,
      top3Accuracy: 0,
      scenarioResults: [],
    };
  }

  let correctTop1 = 0;
  let correctTop3 = 0;
  const scenarioResults: ScenarioEvaluationResult[] = [];

  for (const s of scenarios) {
    const t0 = performance.now();
    const res = matchCollaborators(s.requirement, s.candidates, options.matchOptions);
    let rankedIds = res.ranked.map((r) => r.candidateId);
    if (method !== "proposed") {
      rankedIds = rankWithBaseline(method, s.requirement, s.candidates, {
        config: options.matchOptions?.config,
        seed: options.seed ?? 1,
      });
    }
    const durationMs = performance.now() - t0;

    const expectNoMatch = Boolean(s.expectNoMatch);
    const expectedSet = new Set(s.expectedSuitablePartnerIds);
    const top3 = rankedIds.slice(0, 3);

    let top1Correct: boolean;
    let top3Correct: boolean;
    if (expectNoMatch) {
      top1Correct = res.status === "NO_SUITABLE_COLLABORATOR" && rankedIds.length === 0;
      top3Correct = top1Correct;
    } else {
      top1Correct = res.status === "RECOMMENDED" && rankedIds.length > 0 && expectedSet.has(rankedIds[0]!);
      top3Correct = res.status === "RECOMMENDED" && top3.some((id) => expectedSet.has(id));
    }

    if (top1Correct) correctTop1++;
    if (top3Correct) correctTop3++;

    scenarioResults.push({
      scenarioId: s.id,
      title: s.title,
      category: s.category,
      status: res.status,
      predictedTop3Ids: top3,
      expectedSuitablePartnerIds: [...s.expectedSuitablePartnerIds],
      expectNoMatch,
      top1Correct,
      top3Correct,
      durationMs,
    });
  }

  const totalScenarios = scenarios.length;
  return {
    method,
    totalScenarios,
    correctTop1,
    correctTop3,
    top1Accuracy: Math.round((correctTop1 / totalScenarios) * 1000) / 10,
    top3Accuracy: Math.round((correctTop3 / totalScenarios) * 1000) / 10,
    scenarioResults,
  };
}
