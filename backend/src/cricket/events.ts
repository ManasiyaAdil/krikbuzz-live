import type { ExtraType, WicketType } from '@prisma/client';
import type { WsScoreboardSnapshot } from '../ws/protocol';

/**
 * Post-commit domain events for Phase 3 WebSocket broadcasting
 * and Phase 4 prediction locking/settlement.
 */
export interface BallCommittedEvent {
  type: 'ball_committed';
  id: string;
  matchId: string;
  matchCycleId: string;
  cycleNumber: number;
  inningsNumber: number;
  seq: number;
  overNumber: number;
  ballInOver: number;
  batterId: string;
  batterName: string;
  bowlerId: string;
  bowlerName: string;
  runsOffBat: number;
  extraRuns: number;
  totalRuns: number;
  extraType: ExtraType;
  isLegal: boolean;
  isWicket: boolean;
  wicketType: WicketType | null;
  dismissedPlayerId: string | null;
  inningsRuns: number;
  inningsWickets: number;
  inningsLegalBalls: number;
  overs: string;
  runRate: number;
  description: string;
  descriptionSource: 'deterministic';
  isAiGenerated: false;
  createdAt: string;
  committedAt: string;
  scoreboard?: WsScoreboardSnapshot;
}

export interface OverStartedEvent {
  type: 'over_started';
  matchId: string;
  matchCycleId: string;
  cycleNumber: number;
  inningsNumber: number;
  overNumber: number;
  startingSeq: number;
}

export interface OverCompletedEvent {
  type: 'over_completed';
  matchId: string;
  matchCycleId: string;
  cycleNumber: number;
  inningsNumber: number;
  overNumber: number;
  totalRunsInOver: number;
  incomplete: boolean;
  endingSeq: number;
}

export interface InningsCompletedEvent {
  type: 'innings_completed';
  matchId: string;
  matchCycleId: string;
  cycleNumber: number;
  inningsNumber: number;
  totalRuns: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  targetRuns: number | null;
}

export interface MatchCycleCompletedEvent {
  type: 'match_cycle_completed';
  matchId: string;
  completedCycleId: string;
  completedCycleNumber: number;
  nextCycleId: string;
  nextCycleNumber: number;
  winnerTeamId: string | null;
  resultText: string;
}

export type DomainMatchEvent =
  | BallCommittedEvent
  | OverStartedEvent
  | OverCompletedEvent
  | InningsCompletedEvent
  | MatchCycleCompletedEvent;

export type DomainEventListener = (event: DomainMatchEvent) => void | Promise<void>;

export interface MatchEventPublisher {
  publish(event: DomainMatchEvent): void;
  subscribe(listener: DomainEventListener): () => void;
}

export class InProcessMatchEventBus implements MatchEventPublisher {
  private readonly listeners = new Set<DomainEventListener>();

  subscribe(listener: DomainEventListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  publish(event: DomainMatchEvent): void {
    for (const listener of this.listeners) {
      try {
        const result = listener(event);
        if (result && typeof (result as Promise<void>).catch === 'function') {
          (result as Promise<void>).catch(() => {
            // Subscribers must not disrupt committed match progression.
          });
        }
      } catch {
        // Isolate subscriber errors from simulator loop.
      }
    }
  }
}
