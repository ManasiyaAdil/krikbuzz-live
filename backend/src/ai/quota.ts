import type Redis from 'ioredis';

export interface AiQuotaTracker {
  tryConsume(scope: string, dailyLimit: number): Promise<{ allowed: boolean; used: number }>;
  getUsage(scope: string): Promise<number>;
}

function utcDayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Single-instance in-memory fallback tracker (resets on restart).
 */
export class InMemoryAiQuotaTracker implements AiQuotaTracker {
  private readonly counts = new Map<string, number>();

  async tryConsume(scope: string, dailyLimit: number): Promise<{ allowed: boolean; used: number }> {
    const key = `${scope}:${utcDayKey()}`;
    const cur = this.counts.get(key) ?? 0;
    if (cur >= dailyLimit) return { allowed: false, used: cur };
    const next = cur + 1;
    this.counts.set(key, next);
    return { allowed: true, used: next };
  }

  async getUsage(scope: string): Promise<number> {
    return this.counts.get(`${scope}:${utcDayKey()}`) ?? 0;
  }
}

/**
 * Shared atomic Redis AI quota tracker (survives restarts & prevents per-instance budget multiplication).
 * Uses UTC day keys with 48h TTL. Note: actual Gemini quotas reset per provider Pacific-time window,
 * so configure `dailyLimit` conservatively below your tier allowance.
 */
const CONSUME_QUOTA_LUA = `
local key = KEYS[1]
local limit = tonumber(ARGV[1])
local ttl = tonumber(ARGV[2])

local cur = tonumber(redis.call('GET', key) or '0')
if cur >= limit then
  return {0, cur}
end
local nextVal = redis.call('INCR', key)
if nextVal == 1 then
  redis.call('EXPIRE', key, ttl)
end
return {1, nextVal}
`;

export class RedisAiQuotaTracker implements AiQuotaTracker {
  constructor(
    private readonly redis: Redis,
    private readonly prefix = 'krikbuzz:ai-quota:'
  ) {}

  async tryConsume(scope: string, dailyLimit: number): Promise<{ allowed: boolean; used: number }> {
    const key = `${this.prefix}${scope}:${utcDayKey()}`;
    const res = (await this.redis.eval(
      CONSUME_QUOTA_LUA,
      1,
      key,
      String(dailyLimit),
      String(48 * 3600)
    )) as [number, number];
    return { allowed: Number(res[0]) === 1, used: Number(res[1] ?? 0) };
  }

  async getUsage(scope: string): Promise<number> {
    const val = await this.redis.get(`${this.prefix}${scope}:${utcDayKey()}`);
    return Number(val ?? 0);
  }
}
