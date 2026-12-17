import {
  FACTOR_KEYS,
  FACTOR_LABELS,
  type Explanation,
  type FactorExplanation,
  type FactorKey,
  type Weights,
} from "./types";
import type { ScoredCandidate } from "./scoring";

const pct = (x: number, digits = 0) => `${(x * 100).toFixed(digits)}%`;

/**
 * Explanation = the additive decomposition of M_i (paper Eq. 11) plus rule-based flags.
 * Deterministic text templates; no generative model.
 */
export function buildExplanation(s: ScoredCandidate, weights: Weights, excess?: number): Explanation {
  const factors: FactorExplanation[] = FACTOR_KEYS.map((key) => ({
    key,
    label: FACTOR_LABELS[key],
    score: s.factors[key],
    weight: weights[key],
    contribution: s.contributions[key],
    share: s.score > 0 ? s.contributions[key] / s.score : 0,
  }));

  let strongest: FactorKey = FACTOR_KEYS[0]!;
  let weakest: FactorKey = FACTOR_KEYS[0]!;
  for (const f of factors) {
    if (f.contribution > s.contributions[strongest]) strongest = f.key;
    if (f.score < s.factors[weakest]) weakest = f.key;
  }

  const flags: string[] = [];
  if (excess !== undefined && excess > 0) {
    const coverage = Math.min(Math.max(s.candidate.availableCapacity, 0) / excess, 1);
    if (coverage < 1) flags.push(`Covers ${pct(coverage)} of the excess workload`);
  } else if (s.factors.capacity < 0.5) {
    flags.push(`Covers ${pct(s.factors.capacity * 2)} of the excess workload`);
  }
  if (s.factors.availability < 1) flags.push(`Available for ${pct(s.factors.availability)} of the required window`);
  if (s.candidate.ratingCount === 0) flags.push("No rating history yet");
  if (s.factors.location < 0.25) flags.push("Near the maximum acceptable distance");

  const summary =
    `Match score ${pct(s.score, 1)}. ` +
    `Largest contribution: ${FACTOR_LABELS[strongest].toLowerCase()} (${pct(s.factors[strongest])}). ` +
    `Lowest factor: ${FACTOR_LABELS[weakest].toLowerCase()} (${pct(s.factors[weakest])}).`;

  return { factors, strongest, weakest, flags, summary };
}
