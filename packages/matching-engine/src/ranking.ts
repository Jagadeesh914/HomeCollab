import type { ScoredCandidate } from "./scoring";

/** 32-bit FNV-1a. Used only to break exact ties without favouring older/lower IDs. */
export function fnv1a32(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

const q = (x: number) => Math.round(x * 1e6);

/**
 * Deterministic total order (the paper's Eq. 10 only says argmax):
 * score desc (to 1e-6, absorbing float noise), then skill desc, reliability desc,
 * distance asc, then a per-request hash of the ID, then the ID itself.
 */
export function compareScored(requestId: string) {
  return (a: ScoredCandidate, b: ScoredCandidate): number => {
    if (q(a.score) !== q(b.score)) return q(b.score) - q(a.score);
    if (q(a.factors.skill) !== q(b.factors.skill)) return q(b.factors.skill) - q(a.factors.skill);
    if (q(a.factors.reliability) !== q(b.factors.reliability)) return q(b.factors.reliability) - q(a.factors.reliability);
    if (q(a.metrics.distanceKm) !== q(b.metrics.distanceKm)) return q(a.metrics.distanceKm) - q(b.metrics.distanceKm);
    const ha = fnv1a32(`${requestId}:${a.candidate.id}`);
    const hb = fnv1a32(`${requestId}:${b.candidate.id}`);
    if (ha !== hb) return ha - hb;
    return a.candidate.id < b.candidate.id ? -1 : a.candidate.id > b.candidate.id ? 1 : 0;
  };
}
