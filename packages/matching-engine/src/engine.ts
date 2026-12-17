import { resolveConfig, type EngineConfig, type FeasibilityConfig } from "./config";
import { buildExplanation } from "./explain";
import { evaluateFeasibility, type FeasibilityContext } from "./feasibility";
import { compareScored } from "./ranking";
import { scoreCandidate, type ScoredCandidate } from "./scoring";
import { MS_PER_HOUR } from "./time";
import { assertValid } from "./validation";
import type {
  CandidateMetrics,
  CandidateProfile,
  CollaborationRequirement,
  FeasibilityReason,
  MatchResult,
  RejectedCandidate,
  Weights,
} from "./types";

export const ENGINE_VERSION = "0.1.0";

export interface PreparedMatch {
  excess: number;
  context: FeasibilityContext;
  weights: Weights;
  feasible: Array<{ candidate: CandidateProfile; metrics: CandidateMetrics }>;
  rejected: RejectedCandidate[];
}

const emptyCounts = (): Record<FeasibilityReason, number> => ({
  CAPACITY: 0,
  WORKLOAD: 0,
  SKILLS: 0,
  AVAILABILITY: 0,
  PREPARATION_TIME: 0,
  LOCATION: 0,
  SELF: 0,
});

/** Stages 1-3 of the paper's Algorithm 1: excess demand, candidate set, feasibility filtering. */
export function prepareMatch(
  requirement: CollaborationRequirement,
  candidates: readonly CandidateProfile[],
  config: EngineConfig,
): PreparedMatch {
  assertValid(requirement, candidates);
  const excess = Math.max(0, requirement.demand - requirement.ownCapacity); // Eq. 1
  const context: FeasibilityContext = {
    requirement,
    excess,
    maxDistanceKm: requirement.maxDistanceKm ?? config.feasibility.defaultMaxDistanceKm,
    requiredHours: (requirement.window.end - requirement.window.start) / MS_PER_HOUR,
    config: config.feasibility as FeasibilityConfig,
  };
  const feasible: PreparedMatch["feasible"] = [];
  const rejected: RejectedCandidate[] = [];
  if (excess > 0) {
    for (const candidate of candidates) {
      const out = evaluateFeasibility(candidate, context);
      if (out.feasible) feasible.push({ candidate, metrics: out.metrics });
      else rejected.push({ candidateId: candidate.id, name: candidate.name, reasons: out.reasons, metrics: out.metrics });
    }
  }
  return { excess, context, weights: config.weights, feasible, rejected };
}

export interface MatchOptions {
  config?: Parameters<typeof resolveConfig>[0];
  /** Return at most this many ranked candidates (diagnostics still count all). */
  topK?: number;
}

/** The paper's Algorithm 1 (single-partner): returns a ranked, explained list or a clear status. */
export function matchCollaborators(
  requirement: CollaborationRequirement,
  candidates: readonly CandidateProfile[],
  options: MatchOptions = {},
): MatchResult {
  const config = resolveConfig(options.config);
  const prepared = prepareMatch(requirement, candidates, config);
  const { excess, context, weights } = prepared;

  const diagnostics = {
    evaluated: excess > 0 ? candidates.length : 0,
    feasible: prepared.feasible.length,
    rejectedByReason: emptyCounts(),
  };
  for (const r of prepared.rejected) for (const reason of r.reasons) diagnostics.rejectedByReason[reason]++;

  if (excess === 0) {
    return { engineVersion: ENGINE_VERSION, status: "COLLABORATION_NOT_REQUIRED", excessWorkload: 0, ranked: [], rejected: [], diagnostics };
  }
  if (prepared.feasible.length === 0) {
    return { engineVersion: ENGINE_VERSION, status: "NO_SUITABLE_COLLABORATOR", excessWorkload: excess, ranked: [], rejected: prepared.rejected, diagnostics };
  }

  const scored: ScoredCandidate[] = prepared.feasible.map(({ candidate, metrics }) =>
    scoreCandidate(candidate, metrics, excess, context.maxDistanceKm, context.requiredHours, weights),
  );
  scored.sort(compareScored(requirement.requestId));
  const limited = options.topK !== undefined ? scored.slice(0, Math.max(0, options.topK)) : scored;

  return {
    engineVersion: ENGINE_VERSION,
    status: "RECOMMENDED",
    excessWorkload: excess,
    ranked: limited.map((s, i) => ({
      rank: i + 1,
      candidateId: s.candidate.id,
      name: s.candidate.name,
      score: s.score,
      factors: s.factors,
      contributions: s.contributions,
      metrics: s.metrics,
      explanation: buildExplanation(s, weights, excess),
    })),
    rejected: prepared.rejected,
    diagnostics,
  };
}
