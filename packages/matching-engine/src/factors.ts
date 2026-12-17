import { ValidationError } from "./errors";

/**
 * Factor scores, Eqs. 4-8 of the presented paper. Pure functions, all in [0,1].
 */

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

export function normalizeSkillSet(list: readonly string[]): Set<string> {
  return new Set(list.map(norm).filter((s) => s.length > 0));
}

/** Eq. 4: |R ∩ K_i| / |R|. */
export function skillScore(required: readonly string[], candidate: readonly string[]): number {
  const R = normalizeSkillSet(required);
  if (R.size === 0) throw new ValidationError(["requiredSkills must contain at least one skill"]);
  const K = normalizeSkillSet(candidate);
  let hits = 0;
  for (const r of R) if (K.has(r)) hits++;
  return hits / R.size;
}

/** Eq. 5: min(C_i / E, 1). Requires E > 0. */
export function capacityScore(availableCapacity: number, excess: number): number {
  if (!(excess > 0)) throw new ValidationError(["excess workload must be > 0"]);
  return Math.min(Math.max(availableCapacity, 0) / excess, 1);
}

/** Eq. 6: max(0, 1 - d_i / d_max). */
export function locationScore(distanceKm: number, maxDistanceKm: number): number {
  if (!(maxDistanceKm > 0)) throw new ValidationError(["maxDistanceKm must be > 0"]);
  return Math.max(0, 1 - distanceKm / maxDistanceKm);
}

/** Eq. 7: min(T_overlap / T_req, 1). */
export function availabilityScore(overlapHours: number, requiredHours: number): number {
  if (!(requiredHours > 0)) throw new ValidationError(["required window must be > 0 hours"]);
  return Math.min(Math.max(overlapHours, 0) / requiredHours, 1);
}
