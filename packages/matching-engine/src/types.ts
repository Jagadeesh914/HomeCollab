/** Epoch milliseconds. */
export type EpochMs = number;

export interface TimeInterval {
  start: EpochMs;
  end: EpochMs;
}

export interface GeoPoint {
  lat: number;
  lng: number;
}

/** The six selection factors of the presented paper (Table 2). */
export type FactorKey =
  | "skill"
  | "capacity"
  | "location"
  | "availability"
  | "reliability"
  | "experience";

export const FACTOR_KEYS: readonly FactorKey[] = [
  "skill",
  "capacity",
  "location",
  "availability",
  "reliability",
  "experience",
] as const;

export const FACTOR_LABELS: Record<FactorKey, string> = {
  skill: "Skill compatibility",
  capacity: "Capacity availability",
  location: "Location suitability",
  availability: "Availability compatibility",
  reliability: "Reliability / rating",
  experience: "Experience",
};

export type Weights = Record<FactorKey, number>;
export type FactorScores = Record<FactorKey, number>;

/** Paper notation in comments: D, C, R, d_max, T_req, ... */
export interface CollaborationRequirement {
  requestId: string;
  requesterId: string;
  /** D: incoming demand, in production units (e.g. cakes). */
  demand: number;
  /** C: the requester's own available capacity, same units. */
  ownCapacity: number;
  /** R: required skill / product set. */
  requiredSkills: string[];
  /** Order location (distance origin). */
  location: GeoPoint;
  /** Required collaboration window. T_req = end - start. */
  window: TimeInterval;
  /** Hours of preparation the work needs. */
  preparationHours: number;
  /** d_max in km. Falls back to the engine config default. */
  maxDistanceKm?: number;
}

export interface CandidateProfile {
  id: string;
  name?: string;
  /** K_i: skills / products the candidate offers. */
  skills: string[];
  /** C_i: free capacity in the same units as demand. */
  availableCapacity: number;
  /** Current workload as a share of total capacity, 0..1. */
  workloadRatio: number;
  /** Absolute availability intervals (callers expand weekly schedules). */
  availability: TimeInterval[];
  location: GeoPoint;
  /** R_i in [0,1]: normalized reliability / rating (see reliability.ts). */
  reliability: number;
  /** X_i in [0,1]: normalized experience (see reliability.ts). */
  experience: number;
  /** Number of ratings behind `reliability`; display / flags only. */
  ratingCount?: number;
}

export type FeasibilityReason =
  | "CAPACITY"
  | "WORKLOAD"
  | "SKILLS"
  | "AVAILABILITY"
  | "PREPARATION_TIME"
  | "LOCATION"
  /** Operational guard, not a paper constraint: the requester is never their own partner. */
  | "SELF";

export interface CandidateMetrics {
  distanceKm: number;
  overlapHours: number;
  skillCoverage: number;
}

export interface FactorExplanation {
  key: FactorKey;
  label: string;
  /** S_k,i in [0,1]. */
  score: number;
  /** w_k. */
  weight: number;
  /** C_k,i = w_k * S_k,i. */
  contribution: number;
  /** contribution / M_i (0 when M_i = 0). */
  share: number;
}

export interface Explanation {
  factors: FactorExplanation[];
  /** Factor with the largest contribution. */
  strongest: FactorKey;
  /** Factor with the lowest score. */
  weakest: FactorKey;
  flags: string[];
  summary: string;
}

export interface RankedCandidate {
  rank: number;
  candidateId: string;
  name?: string;
  /** M_i in [0,1]. */
  score: number;
  factors: FactorScores;
  contributions: FactorScores;
  metrics: CandidateMetrics;
  explanation: Explanation;
}

export interface RejectedCandidate {
  candidateId: string;
  name?: string;
  reasons: FeasibilityReason[];
  metrics: CandidateMetrics;
}

export type MatchStatus =
  | "COLLABORATION_NOT_REQUIRED"
  | "RECOMMENDED"
  | "NO_SUITABLE_COLLABORATOR";

export interface MatchDiagnostics {
  evaluated: number;
  feasible: number;
  rejectedByReason: Record<FeasibilityReason, number>;
}

export interface MatchResult {
  engineVersion: string;
  status: MatchStatus;
  /** E = max(0, D - C). */
  excessWorkload: number;
  ranked: RankedCandidate[];
  rejected: RejectedCandidate[];
  diagnostics: MatchDiagnostics;
}
