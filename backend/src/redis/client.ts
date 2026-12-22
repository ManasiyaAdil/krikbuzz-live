import Redis from 'ioredis';
import type { Logger } from '../config/logger';

export interface RedisClients {
  publisher: Redis;
  subscriber: Redis;
  command: Redis;
  close(): Promise<void>;
}

/**
 * Creates separate Redis connections for:
 * - pub/sub publisher
 * - pub/sub subscriber (Redis puts subscribed connections into subscriber-only mode)
 * - atomic commands (sliding-window Lua rate limiter & shared AI quota counter)
 * Supports TLS automatically when REDIS_URL uses `rediss://`. Never logs credentials.
 */
export function createRedisClients(redisUrl: string, logger: Logger): RedisClients {
  const isTls = redisUrl.startsWith('rediss://');

  const makeClient = (role: string) => {
    const client = new Redis(redisUrl, {
      tls: isTls ? {} : undefined,
      maxRetriesPerRequest: 3,
      enableReadyCheck: true,
      retryStrategy: (times) => Math.min(times * 250, 3000)
    });

    client.on('ready', () => {
      logger.info('redis_connected', { role, tls: isTls });
    });
    client.on('error', (err) => {
      logger.warn('redis_error', { role, errorName: err.name });
    });
    client.on('close', () => {
      logger.info('redis_closed', { role });
    });
    return client;
  };

  const publisher = makeClient('publisher');
  const subscriber = makeClient('subscriber');
  const command = makeClient('command');

  return {
    publisher,
    subscriber,
    command,
    async close() {
      await Promise.allSettled([
        publisher.quit(),
        subscriber.quit(),
        command.quit()
      ]);
    }
  };
}
