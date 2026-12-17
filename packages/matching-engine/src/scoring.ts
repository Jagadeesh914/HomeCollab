import { availabilityScore, capacityScore, locationScore } from "./factors";
import {
  FACTOR_KEYS,
  type CandidateMetrics,
  type CandidateProfile,
  type FactorScores,
  type Weights,
} from "./types";

export interface ScoredCandidate {
  candidate: CandidateProfile;
  metrics: CandidateMetrics;
  factors: FactorScores;
  contributions: FactorScores;
  /** M_i, Eq. 9. */
  score: number;
}

/** Eqs. 4-9 and 11: factor scores S_k,i, contributions C_k,i = w_k * S_k,i, and M_i = sum_k C_k,i. */
export function scoreCandidate(
  candidate: CandidateProfile,
  metrics: CandidateMetrics,
  excess: number,
  maxDistanceKm: number,
  requiredHours: number,
  weights: Weights,
): ScoredCandidate {
  const factors: FactorScores = {
    skill: metrics.skillCoverage,
    capacity: capacityScore(candidate.availableCapacity, excess),
    location: locationScore(metrics.distanceKm, maxDistanceKm),
    availability: availabilityScore(metrics.overlapHours, requiredHours),
    reliability: candidate.reliability,
    experience: candidate.experience,
  };
  const contributions = {} as FactorScores;
  let score = 0;
  for (const k of FACTOR_KEYS) {
    contributions[k] = weights[k] * factors[k];
    score += contributions[k];
  }
  return { candidate, metrics, factors, contributions, score };
}
