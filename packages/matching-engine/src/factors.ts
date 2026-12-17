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

/**
 * Headroom-aware capacity score in [0, 1] extending Eq. 5. Requires E > 0.
 * Under single-partner coverage (C_i >= E), rewards spare headroom above E instead of
 * clamping every feasible candidate to 1:
 *   - C_i <= 0:     0
 *   - 0 < C_i < E:  0.5 * (C_i / E)   in (0, 0.5)
 *   - C_i >= E:     1 - E / (2 * C_i) in [0.5, 1)
 */
export function capacityScore(availableCapacity: number, excess: number): number {
  if (!(excess > 0)) throw new ValidationError(["excess workload must be > 0"]);
  const c = Math.max(availableCapacity, 0);
  if (c === 0) return 0;
  if (c < excess) return 0.5 * (c / excess);
  return 1 - excess / (2 * c);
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
