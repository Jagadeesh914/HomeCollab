import { ValidationError } from "./errors";
import { FACTOR_KEYS, type Weights } from "./types";

/** Table 2 of the presented paper. Sum = 1. */
export const PAPER_WEIGHTS: Weights = {
  skill: 0.3,
  capacity: 0.25,
  location: 0.15,
  availability: 0.15,
  reliability: 0.1,
  experience: 0.05,
};

/**
 * The paper lists WHICH constraints are mandatory but gives no thresholds.
 * Every value here is an IMPLEMENTATION CHOICE (not from the paper),
 * exposed so it can be changed and reported.
 */
export interface FeasibilityConfig {
  /** Candidate needs C_i >= fraction * E. 1.0 = must cover the whole excess. */
  minCapacityFraction: number;
  /** Candidates busier than this share of capacity are excluded. */
  maxWorkloadRatio: number;
  /** Minimum share of required skills the candidate must have. */
  minSkillCoverage: number;
  /** Minimum share of the required window the candidate must be available. */
  minAvailabilityFraction: number;
  /** d_max (km) when the requirement does not set one. */
  defaultMaxDistanceKm: number;
}

export interface EngineConfig {
  weights: Weights;
  feasibility: FeasibilityConfig;
}

export const DEFAULT_CONFIG: EngineConfig = {
  weights: PAPER_WEIGHTS,
  feasibility: {
    minCapacityFraction: 1.0,
    maxWorkloadRatio: 0.9,
    minSkillCoverage: 0.5,
    minAvailabilityFraction: 0.5,
    defaultMaxDistanceKm: 15,
  },
};

export function resolveConfig(partial?: {
  weights?: Partial<Weights>;
  feasibility?: Partial<FeasibilityConfig>;
}): EngineConfig {
  const config: EngineConfig = {
    weights: { ...DEFAULT_CONFIG.weights, ...partial?.weights },
    feasibility: { ...DEFAULT_CONFIG.feasibility, ...partial?.feasibility },
  };
  validateConfig(config);
  return config;
}

export function validateConfig(config: EngineConfig): void {
  const issues: string[] = [];
  let sum = 0;
  for (const k of FACTOR_KEYS) {
    const w = config.weights[k];
    if (!Number.isFinite(w) || w < 0) issues.push(`weights.${k} must be a non-negative number`);
    else sum += w;
  }
  if (Math.abs(sum - 1) > 1e-9) issues.push(`weights must sum to 1 (got ${sum})`);
  const f = config.feasibility;
  const frac = (name: string, v: number) => {
    if (!Number.isFinite(v) || v <= 0 || v > 1) issues.push(`feasibility.${name} must be in (0, 1]`);
  };
  frac("minCapacityFraction", f.minCapacityFraction);
  frac("maxWorkloadRatio", f.maxWorkloadRatio);
  frac("minSkillCoverage", f.minSkillCoverage);
  frac("minAvailabilityFraction", f.minAvailabilityFraction);
  if (!Number.isFinite(f.defaultMaxDistanceKm) || f.defaultMaxDistanceKm <= 0)
    issues.push("feasibility.defaultMaxDistanceKm must be > 0");
  if (issues.length) throw new ValidationError(issues);
}
