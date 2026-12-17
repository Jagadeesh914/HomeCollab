import type { FeasibilityConfig } from "./config";
import { skillScore } from "./factors";
import { haversineKm } from "./geo";
import { MS_PER_HOUR, overlapMs } from "./time";
import type {
  CandidateMetrics,
  CandidateProfile,
  CollaborationRequirement,
  FeasibilityReason,
} from "./types";

export interface FeasibilityContext {
  requirement: CollaborationRequirement;
  /** E = max(0, D - C). */
  excess: number;
  maxDistanceKm: number;
  requiredHours: number;
  config: FeasibilityConfig;
}

export interface FeasibilityOutcome {
  feasible: boolean;
  reasons: FeasibilityReason[];
  metrics: CandidateMetrics;
}

const EPS = 1e-9;

/**
 * Paper Eq. 2: F_i = 1 iff ALL mandatory constraints hold.
 * Every failing constraint is reported (not just the first) to support diagnostics.
 */
export function evaluateFeasibility(c: CandidateProfile, ctx: FeasibilityContext): FeasibilityOutcome {
  const { requirement: r, config } = ctx;
  const distanceKm = haversineKm(r.location, c.location);
  const overlapHours = overlapMs(c.availability, r.window) / MS_PER_HOUR;
  const skillCoverage = skillScore(r.requiredSkills, c.skills);
  const metrics: CandidateMetrics = { distanceKm, overlapHours, skillCoverage };

  const reasons: FeasibilityReason[] = [];
  if (c.id === r.requesterId) reasons.push("SELF");
  if (c.availableCapacity + EPS < config.minCapacityFraction * ctx.excess) reasons.push("CAPACITY");
  if (c.workloadRatio > config.maxWorkloadRatio + EPS) reasons.push("WORKLOAD");
  if (skillCoverage + EPS < config.minSkillCoverage) reasons.push("SKILLS");
  if (overlapHours / ctx.requiredHours + EPS < config.minAvailabilityFraction) reasons.push("AVAILABILITY");
  if (overlapHours + EPS < r.preparationHours) reasons.push("PREPARATION_TIME");
  if (distanceKm > ctx.maxDistanceKm + EPS) reasons.push("LOCATION");

  return { feasible: reasons.length === 0, reasons, metrics };
}
