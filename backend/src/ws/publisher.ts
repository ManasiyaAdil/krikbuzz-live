import type { WsBallMessage } from './protocol';

export type WsBallFanoutHandler = (message: WsBallMessage) => void;

/**
 * Transport abstraction enabling Phase 8 Redis pub/sub replacement
 * without changing MatchWebSocketHub's replay or delivery logic.
 */
export interface WsBroadcastTransport {
  publishBall(message: WsBallMessage): void | Promise<void>;
  subscribeBall(handler: WsBallFanoutHandler): () => void;
  close(): Promise<void>;
}

export class InProcessWsBroadcastTransport implements WsBroadcastTransport {
  private readonly handlers = new Set<WsBallFanoutHandler>();

  publishBall(message: WsBallMessage): void {
    for (const handler of this.handlers) {
      try {
        handler(message);
      } catch {
        // Isolate subscriber errors so one handler never blocks fan-out.
      }
    }
  }

  subscribeBall(handler: WsBallFanoutHandler): () => void {
    this.handlers.add(handler);
    return () => {
      this.handlers.delete(handler);
    };
  }

  async close(): Promise<void> {
    this.handlers.clear();
  }
}
