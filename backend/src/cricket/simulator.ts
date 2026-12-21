import type { Logger } from '../config/logger';
import type { MatchService } from '../services/match.service';

export interface SimulatorOptions {
  matchId: string;
  intervalMs: number;
  matchService: MatchService;
  logger: Logger;
}

/**
 * Self-healing sequential timer scheduler for the always-live demo match.
 * Uses a chained setTimeout (instead of overlapping setInterval) plus an inFlight guard
 * so a slow database round-trip never produces overlapping ticks.
 */
export class MatchSimulatorScheduler {
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private inFlight: Promise<void> | null = null;
  private lastTickStartedAt = 0;

  constructor(private readonly options: SimulatorOptions) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    this.options.logger.info('Match simulator started', {
      matchId: this.options.matchId,
      intervalMs: this.options.intervalMs
    });
    // Kick off quickly after startup so the match stays live immediately.
    this.scheduleNext(150);
  }

  private scheduleNext(delayMs: number): void {
    if (!this.running) return;
    this.timer = setTimeout(() => {
      this.inFlight = this.runTick().finally(() => {
        this.inFlight = null;
        if (!this.running) return;
        const elapsed = Date.now() - this.lastTickStartedAt;
        // Maintain target cadence without busy-looping if a transaction took longer than intervalMs.
        const nextDelay = Math.max(250, this.options.intervalMs - elapsed);
        this.scheduleNext(nextDelay);
      });
    }, delayMs);
    this.timer.unref?.();
  }

  private async runTick(): Promise<void> {
    if (!this.running) return;
    this.lastTickStartedAt = Date.now();
    try {
      const result = await this.options.matchService.simulateOneDelivery(this.options.matchId);
      this.options.logger.debug('Simulator delivery committed', {
        matchId: result.ball.matchId,
        seq: result.ball.seq,
        cycleNumber: result.ball.cycleNumber,
        innings: result.ball.innings,
        over: result.ball.over,
        ballInOver: result.ball.ballInOver,
        runs: result.ball.runs,
        isWicket: result.ball.isWicket,
        extraType: result.ball.extraType
      });
    } catch (error) {
      this.options.logger.error('Simulator tick failed (will retry on next interval)', {
        matchId: this.options.matchId,
        errorName: error instanceof Error ? error.name : 'UnknownError',
        message: error instanceof Error ? error.message : String(error)
      });
    }
  }

  async stop(): Promise<void> {
    if (!this.running) return;
    this.running = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.inFlight) {
      await this.inFlight;
    }
    this.options.logger.info('Match simulator stopped cleanly', {
      matchId: this.options.matchId
    });
  }
}
