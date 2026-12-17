import { resolveConfig } from "./config";
import { prepareMatch } from "./engine";
import { compareScored, fnv1a32 } from "./ranking";
import { scoreCandidate } from "./scoring";
import type { CandidateProfile, CollaborationRequirement } from "./types";

/** Comparison methods from Section 6.2 of the paper. All rank the SAME feasible set. */
export type BaselineMethod = "random-eligible" | "nearest" | "skill-only";

/** Small seeded PRNG so "Random Eligible" is reproducible. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Returns candidate IDs, best first, for the chosen baseline. */
export function rankWithBaseline(
  method: BaselineMethod,
  requirement: CollaborationRequirement,
  candidates: readonly CandidateProfile[],
  options: { config?: Parameters<typeof resolveConfig>[0]; seed?: number } = {},
): string[] {
  const config = resolveConfig(options.config);
  const prepared = prepareMatch(requirement, candidates, config);
  const { excess, context, weights } = prepared;
  if (excess === 0 || prepared.feasible.length === 0) return [];

  const scored = prepared.feasible.map(({ candidate, metrics }) =>
    scoreCandidate(candidate, metrics, excess, context.maxDistanceKm, context.requiredHours, weights),
  );
  const tie = compareScored(requirement.requestId);

  if (method === "random-eligible") {
    const ids = scored.map((s) => s.candidate.id).sort((a, b) => fnv1a32(a) - fnv1a32(b) || (a < b ? -1 : 1));
    const rng = mulberry32(options.seed ?? 1);
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [ids[i], ids[j]] = [ids[j]!, ids[i]!];
    }
    return ids;
  }
  if (method === "nearest") {
    return [...scored].sort((a, b) => a.metrics.distanceKm - b.metrics.distanceKm || tie(a, b)).map((s) => s.candidate.id);
  }
  return [...scored].sort((a, b) => b.factors.skill - a.factors.skill || tie(a, b)).map((s) => s.candidate.id);
}
