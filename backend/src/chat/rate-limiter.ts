export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterMs: number;
  retryAfterSeconds: number;
}

export interface ChatRateLimiter {
  /**
   * Atomically attempts to reserve one submission slot for `userId`.
   * Counted BEFORE calling external AI moderation so blocked abuse also counts.
   */
  consume(userId: string): RateLimitResult;
  reset(): void;
}

/**
 * True rolling sliding-window rate limiter:
 * Allows at most `maxRequests` (default: 5) within any rolling `windowMs` (default: 10_000ms)
 * per authenticated user ID across all tabs and sessions.
 *
 * Single-instance note: Stored in memory so no DB lock is held while awaiting Gemini API calls.
 * Resets on process restart; designed behind ChatRateLimiter interface for drop-in Redis ZSET
 * scaling in Phase 8.
 */
export class InMemorySlidingWindowRateLimiter implements ChatRateLimiter {
  private readonly timestampsByUser = new Map<string, number[]>();
  private opsSincePrune = 0;

  constructor(
    private readonly maxRequests = 5,
    private readonly windowMs = 10_000,
    private readonly nowFn: () => number = () => Date.now()
  ) {}

  consume(userId: string): RateLimitResult {
    const now = this.nowFn();
    const cutoff = now - this.windowMs;

    const existing = this.timestampsByUser.get(userId) ?? [];
    const active = existing.filter((ts) => ts > cutoff);

    if (active.length >= this.maxRequests) {
      const oldest = active[0]!;
      const retryAfterMs = Math.max(1, oldest + this.windowMs - now);
      this.timestampsByUser.set(userId, active);
      return {
        allowed: false,
        remaining: 0,
        retryAfterMs,
        retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000))
      };
    }

    active.push(now);
    this.timestampsByUser.set(userId, active);

    this.opsSincePrune += 1;
    if (this.opsSincePrune >= 500) {
      this.prune(cutoff);
      this.opsSincePrune = 0;
    }

    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - active.length),
      retryAfterMs: 0,
      retryAfterSeconds: 0
    };
  }

  private prune(cutoff: number): void {
    for (const [userId, timestamps] of this.timestampsByUser.entries()) {
      const active = timestamps.filter((ts) => ts > cutoff);
      if (active.length === 0) {
        this.timestampsByUser.delete(userId);
      } else {
        this.timestampsByUser.set(userId, active);
      }
    }
  }

  reset(): void {
    this.timestampsByUser.clear();
  }
}
