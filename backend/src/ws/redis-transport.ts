import type Redis from 'ioredis';
import type { Logger } from '../config/logger';
import type { WsBallMessage, WsServerMessage } from './protocol';
import type { WsBallFanoutHandler, WsBroadcastTransport } from './publisher';

export const REDIS_CHANNEL_PREFIX = 'krikbuzz:match:';

export type RedisNonBallEventHandler = (
  matchId: string,
  event: Exclude<WsServerMessage, WsBallMessage>
) => void;

interface RedisEnvelope {
  originInstanceId: string;
  matchId: string;
  event: WsServerMessage;
}

/**
 * Multi-instance Redis Pub/Sub broadcast transport.
 *
 * Guarantees & honest boundaries:
 * - Separate publisher & subscriber connections.
 * - Routes all 6 realtime event types (`ball`, `commentary_updated`, `prediction_window`,
 *   `leaderboard_updated`, `chat`, `innings_summary`) across instances.
 * - Suppresses echo broadcasts from the originating instance (local fast-path already sent!).
 * - Redis pub/sub is NOT durable: PostgreSQL remains the authoritative source of truth for replay.
 * - Publish errors are logged and isolated so committed deliveries NEVER roll back.
 */
export class RedisWsBroadcastTransport implements WsBroadcastTransport {
  private readonly ballHandlers = new Set<WsBallFanoutHandler>();
  private readonly nonBallHandlers = new Set<RedisNonBallEventHandler>();
  private readonly pattern = `${REDIS_CHANNEL_PREFIX}*`;
  private subscribed = false;

  constructor(
    private readonly publisher: Redis,
    private readonly subscriber: Redis,
    private readonly instanceId: string,
    private readonly logger: Logger
  ) {}

  async init(): Promise<void> {
    if (this.subscribed) return;
    this.subscribed = true;

    this.subscriber.on('pmessage', (_pattern: string, _channel: string, raw: string) => {
      try {
        const envelope = JSON.parse(raw) as RedisEnvelope;
        if (!envelope || !envelope.event || !envelope.matchId) return;
        // Prevent duplicate broadcast on the instance that already published locally via fast-path.
        if (envelope.originInstanceId === this.instanceId) return;

        if (envelope.event.type === 'ball') {
          for (const handler of this.ballHandlers) {
            try {
              handler(envelope.event);
            } catch {
              // Isolate handler errors
            }
          }
        } else {
          for (const handler of this.nonBallHandlers) {
            try {
              handler(envelope.matchId, envelope.event);
            } catch {
              // Isolate handler errors
            }
          }
        }
      } catch {
        this.logger.warn('redis_pubsub_malformed_message', { instanceId: this.instanceId });
      }
    });

    await this.subscriber.psubscribe(this.pattern);
  }

  async publishBall(message: WsBallMessage): Promise<void> {
    await this.publishEnvelope(message.matchId, message);
  }

  async publishNonBall(
    matchId: string,
    event: Exclude<WsServerMessage, WsBallMessage>
  ): Promise<void> {
    await this.publishEnvelope(matchId, event);
  }

  private async publishEnvelope(matchId: string, event: WsServerMessage): Promise<void> {
    const channel = `${REDIS_CHANNEL_PREFIX}${matchId}`;
    const envelope: RedisEnvelope = {
      originInstanceId: this.instanceId,
      matchId,
      event
    };
    try {
      await this.publisher.publish(channel, JSON.stringify(envelope));
    } catch (err) {
      this.logger.warn('redis_publish_failed', {
        matchId,
        eventType: event.type,
        errorName: err instanceof Error ? err.name : 'UnknownError'
      });
    }
  }

  subscribeBall(handler: WsBallFanoutHandler): () => void {
    this.ballHandlers.add(handler);
    return () => {
      this.ballHandlers.delete(handler);
    };
  }

  subscribeNonBall(handler: RedisNonBallEventHandler): () => void {
    this.nonBallHandlers.add(handler);
    return () => {
      this.nonBallHandlers.delete(handler);
    };
  }

  async close(): Promise<void> {
    this.ballHandlers.clear();
    this.nonBallHandlers.clear();
    try {
      await this.subscriber.punsubscribe(this.pattern);
    } catch {
      // Ignore shutdown unsubscribe failures
    }
  }
}
