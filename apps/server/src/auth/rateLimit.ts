/** Fixed-window in-memory rate limiter. Single-process only (documented limitation). */
export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

export class RateLimiter {
  private hits = new Map<string, { count: number; resetAt: number }>();

  constructor(
    private readonly windowMs: number,
    private readonly max: number,
  ) {}

  hit(key: string, nowMs: number): RateLimitResult {
    if (this.hits.size > 10_000) this.prune(nowMs);
    const entry = this.hits.get(key);
    if (!entry || entry.resetAt <= nowMs) {
      this.hits.set(key, { count: 1, resetAt: nowMs + this.windowMs });
      return { allowed: true, retryAfterSeconds: 0 };
    }
    entry.count++;
    if (entry.count > this.max) return { allowed: false, retryAfterSeconds: Math.ceil((entry.resetAt - nowMs) / 1000) };
    return { allowed: true, retryAfterSeconds: 0 };
  }

  private prune(nowMs: number) {
    for (const [k, v] of this.hits) if (v.resetAt <= nowMs) this.hits.delete(k);
  }
}
