import type { Logger } from '../config/logger';
import type { MatchEventPublisher } from '../cricket/events';
import type { PredictionWindowInfo, RankedLeaderboardEntry, BucketLabel } from '../predictions/rules';
import type { PredictionDTO, PrismaPredictionRepository } from '../repositories/prediction.repository';

export interface PredictionRealtimePublisher {
  publishPredictionWindow(window: PredictionWindowInfo): void;
  publishLeaderboardUpdated(matchId: string, leaderboard: RankedLeaderboardEntry[]): void;
}

export class PredictionService {
  private unsubscribe: (() => void) | null = null;

  constructor(
    private readonly predictionRepository: PrismaPredictionRepository,
    private readonly eventPublisher: MatchEventPublisher,
    private readonly realtimePublisher: PredictionRealtimePublisher | null,
    private readonly logger: Logger
  ) {}

  /**
   * Hooks asynchronous post-commit lifecycle listeners so settlement and
   * leaderboard broadcasts NEVER block the critical ball WebSocket broadcast path.
   */
  startLifecycleListener(): void {
    if (this.unsubscribe) return;
    this.unsubscribe = this.eventPublisher.subscribe((event) => {
      if (
        event.type === 'over_started' ||
        event.type === 'match_cycle_completed'
      ) {
        setImmediate(() => {
          void this.broadcastWindow(event.matchId);
        });
      }

      if (event.type === 'over_completed') {
        setImmediate(() => {
          void this.handleOverCompleted({
            matchId: event.matchId,
            matchCycleId: event.matchCycleId,
            inningsNumber: event.inningsNumber,
            overNumber: event.overNumber
          });
        });
      }

      if (event.type === 'innings_completed') {
        setImmediate(() => {
          void this.handleInningsCompleted(event.matchId);
        });
      }
    });
  }

  stopLifecycleListener(): void {
    if (this.unsubscribe) {
      this.unsubscribe();
      this.unsubscribe = null;
    }
  }

  async broadcastWindow(matchId: string): Promise<void> {
    try {
      const window = await this.predictionRepository.getPredictionWindow(matchId);
      this.realtimePublisher?.publishPredictionWindow(window);
    } catch (error) {
      this.logger.debug('Failed to broadcast prediction window update', {
        matchId,
        errorName: error instanceof Error ? error.name : 'UnknownError'
      });
    }
  }

  async handleOverCompleted(params: {
    matchId: string;
    matchCycleId: string;
    inningsNumber: number;
    overNumber: number;
  }): Promise<void> {
    try {
      const summary = await this.predictionRepository.settleOverPredictions(params);
      if (summary.settledCount > 0 || summary.voidedCount > 0) {
        const lb = await this.predictionRepository.getLeaderboard(params.matchId, 'all');
        this.realtimePublisher?.publishLeaderboardUpdated(params.matchId, lb.leaderboard);
      }
      await this.broadcastWindow(params.matchId);
    } catch (error) {
      this.logger.error('Prediction over settlement failed (will recover via reconciler)', {
        matchId: params.matchId,
        errorName: error instanceof Error ? error.name : 'UnknownError'
      });
    }
  }

  async handleInningsCompleted(matchId: string): Promise<void> {
    try {
      const summary = await this.predictionRepository.reconcilePendingSettlements(matchId);
      if (summary.settledCount > 0 || summary.voidedCount > 0) {
        const lb = await this.predictionRepository.getLeaderboard(matchId, 'all');
        this.realtimePublisher?.publishLeaderboardUpdated(matchId, lb.leaderboard);
      }
      await this.broadcastWindow(matchId);
    } catch (error) {
      this.logger.error('Prediction innings reconciliation failed', {
        matchId,
        errorName: error instanceof Error ? error.name : 'UnknownError'
      });
    }
  }

  /**
   * Startup crash recovery: settles any pending/locked predictions for overs or innings
   * that completed before the server restarted.
   */
  async recoverPendingSettlements(matchId: string): Promise<void> {
    try {
      const summary = await this.predictionRepository.reconcilePendingSettlements(matchId);
      if (summary.settledCount > 0 || summary.voidedCount > 0) {
        this.logger.info('Recovered pending prediction settlements on startup', {
          matchId,
          ...summary
        });
      }
    } catch (error) {
      this.logger.error('Startup prediction recovery failed', {
        matchId,
        errorName: error instanceof Error ? error.name : 'UnknownError'
      });
    }
  }

  async getWindow(matchId: string): Promise<PredictionWindowInfo> {
    return this.predictionRepository.getPredictionWindow(matchId);
  }

  async placePrediction(params: {
    userId: string;
    matchId: string;
    innings: number;
    over: number;
    bucket: BucketLabel;
    expectedCycleNumber?: number;
  }): Promise<{ prediction: PredictionDTO; window: PredictionWindowInfo }> {
    return this.predictionRepository.placePredictionAtomic(params);
  }

  async getMyPredictions(matchId: string, userId: string) {
    return this.predictionRepository.getUserPredictions(matchId, userId);
  }

  async getLeaderboard(matchId: string, scope: 'all' | 'current' = 'all') {
    return this.predictionRepository.getLeaderboard(matchId, scope);
  }
}
