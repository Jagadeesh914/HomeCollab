import { resolveConfig, type EngineConfig, type FeasibilityConfig } from "./config";
import { buildExplanation } from "./explain";
import { evaluateFeasibility, type FeasibilityContext } from "./feasibility";
import { compareScored } from "./ranking";
import { scoreCandidate, type ScoredCandidate } from "./scoring";
import { MS_PER_HOUR } from "./time";
import type {
  CandidateMetrics,
  CandidateProfile,
  CollaborationRequirement,
  Explanation,
  FactorScores,
  FeasibilityReason,
  MatchDiagnostics,
  RejectedCandidate,
} from "./types";
import { ValidationError } from "./errors";
import { assertValid } from "./validation";

export const SPLIT_ENGINE_VERSION = "0.2.0";

export type SplitMatchStatus =
  | "COLLABORATION_NOT_REQUIRED"
  | "FULL_ALLOCATION"
  | "PARTIAL_ALLOCATION"
  | "NO_SUITABLE_COLLABORATOR";

export interface SplitAllocation {
  rank: number;
  candidateId: string;
  name?: string;
  allocatedUnits: number;
  availableCapacity: number;
  score: number;
  factors: FactorScores;
  contributions: FactorScores;
  metrics: CandidateMetrics;
  explanation: Explanation;
}

export interface SplitPlanResult {
  engineVersion: string;
  status: SplitMatchStatus;
  excessWorkload: number;
  targetUnits: number;
  allocatedUnits: number;
  remainingUnits: number;
  totalEligibleCapacity: number;
  allocations: SplitAllocation[];
  rejected: RejectedCandidate[];
  diagnostics: MatchDiagnostics;
  shortfallReason: string | null;
}

export interface SplitMatchOptions {
  config?: Parameters<typeof resolveConfig>[0];
  /** Override the units to allocate (for example, remaining unfulfilled excess after rejection). */
  targetUnits?: number;
  /** Candidates already assigned or excluded for this order. */
  excludeCandidateIds?: readonly string[];
  /** Minimum whole units a candidate must be able to cover to join a split (default 1). */
  minSplitUnits?: number;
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

/**
 * Deterministic multi-partner order splitting built on the six-factor matching engine.
 * Preserves all mandatory feasibility filters (except relaxing single-partner whole-excess
 * coverage down to `minSplitUnits`) and ranks eligible partners with the six paper weights
 * and headroom-aware capacity scoring before allocating greedily in rank order.
 */
export function planOrderSplit(
  requirement: CollaborationRequirement,
  candidates: readonly CandidateProfile[],
  options: SplitMatchOptions = {},
): SplitPlanResult {
  assertValid(requirement, candidates);
  if (options.targetUnits !== undefined && (!Number.isFinite(options.targetUnits) || options.targetUnits < 0)) {
    throw new ValidationError(["targetUnits must be a finite number >= 0"]);
  }
  const minSplitUnits = options.minSplitUnits ?? 1;
  if (!Number.isInteger(minSplitUnits) || minSplitUnits < 1) {
    throw new ValidationError(["minSplitUnits must be an integer >= 1"]);
  }

  const baseConfig: EngineConfig = resolveConfig(options.config);
  const excess = Math.max(0, requirement.demand - requirement.ownCapacity);
  const target = options.targetUnits !== undefined ? Math.floor(options.targetUnits) : excess;
  const diagnostics: MatchDiagnostics = {
    evaluated: 0,
    feasible: 0,
    rejectedByReason: emptyCounts(),
  };

  if (target === 0) {
    return {
      engineVersion: SPLIT_ENGINE_VERSION,
      status: "COLLABORATION_NOT_REQUIRED",
      excessWorkload: excess,
      targetUnits: 0,
      allocatedUnits: 0,
      remainingUnits: 0,
      totalEligibleCapacity: 0,
      allocations: [],
      rejected: [],
      diagnostics,
      shortfallReason: null,
    };
  }

  const excluded = new Set(options.excludeCandidateIds ?? []);
  const pool = candidates.filter((c) => !excluded.has(c.id));
  diagnostics.evaluated = pool.length;

  const splitFeasibility: FeasibilityConfig = {
    ...baseConfig.feasibility,
    minCapacityFraction: Math.min(1, Math.max(1e-9, minSplitUnits / target)),
  };
  const context: FeasibilityContext = {
    requirement,
    excess: target,
    maxDistanceKm: requirement.maxDistanceKm ?? baseConfig.feasibility.defaultMaxDistanceKm,
    requiredHours: (requirement.window.end - requirement.window.start) / MS_PER_HOUR,
    config: splitFeasibility,
  };

  const feasible: Array<{ candidate: CandidateProfile; metrics: CandidateMetrics }> = [];
  const rejected: RejectedCandidate[] = [];

  for (const candidate of pool) {
    const out = evaluateFeasibility(candidate, context);
    const reasons = [...out.reasons];
    if (Math.floor(candidate.availableCapacity) < minSplitUnits && !reasons.includes("CAPACITY")) {
      reasons.push("CAPACITY");
    }
    if (reasons.length === 0) {
      feasible.push({ candidate, metrics: out.metrics });
    } else {
      rejected.push({ candidateId: candidate.id, name: candidate.name, reasons, metrics: out.metrics });
      for (const reason of reasons) diagnostics.rejectedByReason[reason]++;
    }
  }
  diagnostics.feasible = feasible.length;

  if (feasible.length === 0) {
    return {
      engineVersion: SPLIT_ENGINE_VERSION,
      status: "NO_SUITABLE_COLLABORATOR",
      excessWorkload: excess,
      targetUnits: target,
      allocatedUnits: 0,
      remainingUnits: target,
      totalEligibleCapacity: 0,
      allocations: [],
      rejected,
      diagnostics,
      shortfallReason:
        pool.length === 0
          ? "No remaining candidate profiles were available to evaluate."
          : `None of the ${pool.length} evaluated candidate(s) satisfied all mandatory feasibility constraints for ${target} unit(s).`,
    };
  }

  const scored: ScoredCandidate[] = feasible.map(({ candidate, metrics }) =>
    scoreCandidate(candidate, metrics, target, context.maxDistanceKm, context.requiredHours, baseConfig.weights),
  );
  scored.sort(compareScored(requirement.requestId));

  let remaining = target;
  let totalEligibleCapacity = 0;
  const allocations: SplitAllocation[] = [];

  for (const s of scored) {
    const cap = Math.floor(s.candidate.availableCapacity);
    totalEligibleCapacity += cap;
    if (remaining <= 0 || cap <= 0) continue;
    const allocatedUnits = Math.min(remaining, cap);
    remaining -= allocatedUnits;
    allocations.push({
      rank: allocations.length + 1,
      candidateId: s.candidate.id,
      name: s.candidate.name,
      allocatedUnits,
      availableCapacity: cap,
      score: s.score,
      factors: s.factors,
      contributions: s.contributions,
      metrics: s.metrics,
      explanation: buildExplanation(s, baseConfig.weights, target),
    });
  }

  const allocatedUnits = target - remaining;
  const status: SplitMatchStatus = remaining === 0 ? "FULL_ALLOCATION" : "PARTIAL_ALLOCATION";
  const shortfallReason =
    remaining > 0
      ? `${feasible.length} eligible partner(s) provided ${allocatedUnits} of ${target} needed units (${remaining} units remain unallocated due to combined capacity limits).`
      : null;

  return {
    engineVersion: SPLIT_ENGINE_VERSION,
    status,
    excessWorkload: excess,
    targetUnits: target,
    allocatedUnits,
    remainingUnits: remaining,
    totalEligibleCapacity,
    allocations,
    rejected,
    diagnostics,
    shortfallReason,
  };
}
