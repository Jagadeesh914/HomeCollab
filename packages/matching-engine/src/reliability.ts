/**
 * Helpers that produce the paper's normalized R_i and X_i (Eq. 8).
 * The paper only says "normalized"; these definitions are IMPLEMENTATION CHOICES.
 */

export interface ReliabilityPrior {
  /** Prior mean in [0,1]: what an unrated entrepreneur is assumed to score. */
  mu0: number;
  /** Prior strength in pseudo-ratings. */
  nu0: number;
}

/** Illustrative defaults, to be calibrated on real platform data. */
export const DEFAULT_RELIABILITY_PRIOR: ReliabilityPrior = { mu0: 0.75, nu0: 10 };

/** Maps a 1-5 star rating to [0,1]. */
export const starsToUnit = (stars: number): number => (stars - 1) / 4;

/**
 * Bayesian-smoothed reliability: (nu0*mu0 + sum(y)) / (nu0 + n), y = (stars-1)/4.
 * With no ratings it returns mu0; with many ratings it approaches their mean.
 */
export function smoothedReliability(
  stars: readonly number[],
  prior: ReliabilityPrior = DEFAULT_RELIABILITY_PRIOR,
): number {
  let sum = 0;
  for (const s of stars) {
    if (!Number.isFinite(s) || s < 1 || s > 5) throw new RangeError(`rating out of range 1-5: ${s}`);
    sum += starsToUnit(s);
  }
  return (prior.nu0 * prior.mu0 + sum) / (prior.nu0 + stars.length);
}

/** X_i: log-saturating experience from completed orders, in [0,1]. */
export function normalizeExperience(completedOrders: number, saturationOrders = 50): number {
  if (!Number.isFinite(completedOrders) || completedOrders < 0) throw new RangeError("completedOrders must be >= 0");
  return Math.min(1, Math.log(1 + completedOrders) / Math.log(1 + saturationOrders));
}

/**
 * Same smoothing as `smoothedReliability`, from aggregates (count, sum of 1-5 star ratings).
 * Lets a database return COUNT/SUM instead of every individual rating.
 */
export function smoothedReliabilityFromSums(
  count: number,
  sumStars: number,
  prior: ReliabilityPrior = DEFAULT_RELIABILITY_PRIOR,
): number {
  if (!Number.isFinite(count) || count < 0) throw new RangeError("count must be >= 0");
  if (count === 0) return prior.mu0;
  if (sumStars < count || sumStars > 5 * count) throw new RangeError("sumStars inconsistent with count (ratings must be 1-5)");
  const sumUnit = (sumStars - count) / 4; // sum of (stars - 1) / 4
  return (prior.nu0 * prior.mu0 + sumUnit) / (prior.nu0 + count);
}
