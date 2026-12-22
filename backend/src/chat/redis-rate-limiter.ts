import crypto from 'node:crypto';
import type Redis from 'ioredis';
import type { RateLimitResult } from './rate-limiter';

/**
 * Atomic distributed rolling sliding-window rate limiter using Redis ZSET + Lua.
 * Guarantees a user cannot bypass the 5-msg/10s cap across multiple server instances,
 * browser tabs, or login sessions.
 *
 * Fail-closed policy: if Redis is unreachable, throws so distributed deployments never
 * silently drop abuse protection.
 */
const SLIDING_WINDOW_LUA = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
local member = ARGV[4]

local cutoff = now - window
redis.call('ZREMRANGEBYSCORE', key, '-inf', cutoff)
local count = redis.call('ZCARD', key)

if count >= limit then
  local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
  local oldestTs = tonumber(oldest[2]) or now
  local retryAfterMs = math.max(1, oldestTs + window - now)
  return {0, 0, retryAfterMs}
end

redis.call('ZADD', key, now, member)
redis.call('PEXPIRE', key, window + 1000)
return {1, math.max(0, limit - count - 1), 0}
`;

export interface AsyncChatRateLimiter {
  consume(userId: string): Promise<RateLimitResult>;
}

export class RedisSlidingWindowRateLimiter implements AsyncChatRateLimiter {
  constructor(
    private readonly redis: Redis,
    private readonly maxRequests = 5,
    private readonly windowMs = 10_000,
    private readonly prefix = 'krikbuzz:rl:chat:'
  ) {}

  async consume(userId: string): Promise<RateLimitResult> {
    const key = `${this.prefix}${userId}`;
    const now = Date.now();
    const member = `${now}:${crypto.randomUUID()}`;

    const raw = (await this.redis.eval(
      SLIDING_WINDOW_LUA,
      1,
      key,
      String(now),
      String(this.windowMs),
      String(this.maxRequests),
      member
    )) as [number, number, number];

    const allowed = Number(raw[0]) === 1;
    const remaining = Number(raw[1] ?? 0);
    const retryAfterMs = Number(raw[2] ?? 0);

    return {
      allowed,
      remaining,
      retryAfterMs,
      retryAfterSeconds: allowed ? 0 : Math.max(1, Math.ceil(retryAfterMs / 1000))
    };
  }
}
