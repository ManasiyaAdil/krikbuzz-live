import type { InningsStatus, MatchStatus, PredictionBucket } from '@prisma/client';
import { getCurrentOverNumber } from '../cricket/rules';

export type BucketLabel = '0-5' | '6-10' | '11+';

export const ALLOWED_BUCKETS: readonly BucketLabel[] = ['0-5', '6-10', '11+'];

const BUCKET_ORDER: Record<BucketLabel, number> = {
  '0-5': 0,
  '6-10': 1,
  '11+': 2
};

export function bucketLabelToEnum(label: BucketLabel): PredictionBucket {
  if (label === '0-5') return 'BUCKET_0_5';
  if (label === '6-10') return 'BUCKET_6_10';
  return 'BUCKET_11_PLUS';
}

export function bucketEnumToLabel(value: PredictionBucket): BucketLabel {
  if (value === 'BUCKET_0_5') return '0-5';
  if (value === 'BUCKET_6_10') return '6-10';
  return '11+';
}

/**
 * Maps total runs scored in an over (including extras) to the official bucket:
 *   0-5  : 0..5 inclusive
 *   6-10 : 6..10 inclusive
 *   11+  : 11 or more
 */
export function calculateActualBucket(totalRunsInOver: number): BucketLabel {
  const safeRuns = Math.max(0, Math.floor(totalRunsInOver));
  if (safeRuns <= 5) return '0-5';
  if (safeRuns <= 10) return '6-10';
  return '11+';
}

/**
 * Official scoring matrix:
 *   Exact match    : 10 points
 *   Adjacent bucket:  3 points
 *   Otherwise      :  0 points
 */
export function calculatePredictionPoints(
  predicted: BucketLabel,
  actual: BucketLabel
): { points: 10 | 3 | 0; resultType: 'exact' | 'adjacent' | 'miss' } {
  const diff = Math.abs(BUCKET_ORDER[predicted] - BUCKET_ORDER[actual]);
  if (diff === 0) return { points: 10, resultType: 'exact' };
  if (diff === 1) return { points: 3, resultType: 'adjacent' };
  return { points: 0, resultType: 'miss' };
}

export interface PredictionWindowInput {
  matchId: string;
  matchStatus: MatchStatus;
  cycleId: string;
  cycleNumber: number;
  oversPerInnings: number;
  activeInningsNumber: number;
  activeInningsStatus: InningsStatus;
  activeInningsLegalBalls: number;
  /** True if ANY delivery (legal, wide, or no-ball) exists for the current over number. */
  hasStartedCurrentOver: boolean;
}

export interface PredictionWindowInfo {
  matchId: string;
  matchCycleId: string;
  cycleNumber: number;
  currentInnings: number;
  currentOver: number;
  currentOverLocked: boolean;
  oversPerInnings: number;
  eligibleInnings: number | null;
  eligibleOver: number | null;
  isOpen: boolean;
  lockReason: string | null;
}

/**
 * Authoritative prediction eligibility rules:
 * - Innings numbers: 1-based (1 or 2).
 * - Prediction target over numbers: 1-based (1..oversPerInnings).
 * - If the current over has NO deliveries yet (not started), that over is eligible.
 * - As soon as the FIRST delivery (legal, wide, or no-ball) commits in an over, it is LOCKED
 *   and the next eligible over becomes currentOver + 1 (or innings 2 over 1 if innings 1 final over is active).
 * - Distant future overs are NOT eligible.
 * - During final over of innings 2, window closes until the next match cycle starts.
 */
export function computePredictionWindow(input: PredictionWindowInput): PredictionWindowInfo {
  const currentOver = Math.min(
    input.oversPerInnings,
    getCurrentOverNumber(input.activeInningsLegalBalls)
  );

  // If the current cycle is completed, no over in this cycle is eligible.
  if (input.matchStatus === 'completed') {
    return {
      matchId: input.matchId,
      matchCycleId: input.cycleId,
      cycleNumber: input.cycleNumber,
      currentInnings: input.activeInningsNumber,
      currentOver,
      currentOverLocked: true,
      oversPerInnings: input.oversPerInnings,
      eligibleInnings: null,
      eligibleOver: null,
      isOpen: false,
      lockReason: 'Match cycle completed; awaiting next cycle'
    };
  }

  // Case A: Current over has NOT started yet (zero balls, wides, or no-balls in it).
  if (
    !input.hasStartedCurrentOver &&
    input.activeInningsStatus !== 'completed' &&
    input.activeInningsLegalBalls < input.oversPerInnings * 6
  ) {
    return {
      matchId: input.matchId,
      matchCycleId: input.cycleId,
      cycleNumber: input.cycleNumber,
      currentInnings: input.activeInningsNumber,
      currentOver,
      currentOverLocked: false,
      oversPerInnings: input.oversPerInnings,
      eligibleInnings: input.activeInningsNumber,
      eligibleOver: currentOver,
      isOpen: true,
      lockReason: null
    };
  }

  // Case B: Current over IS underway (locked) -> next over in same innings if available.
  if (currentOver < input.oversPerInnings && input.activeInningsStatus !== 'completed') {
    return {
      matchId: input.matchId,
      matchCycleId: input.cycleId,
      cycleNumber: input.cycleNumber,
      currentInnings: input.activeInningsNumber,
      currentOver,
      currentOverLocked: true,
      oversPerInnings: input.oversPerInnings,
      eligibleInnings: input.activeInningsNumber,
      eligibleOver: currentOver + 1,
      isOpen: true,
      lockReason: null
    };
  }

  // Case C: Final over of innings 1 is underway or completed -> innings 2 over 1 is open!
  if (input.activeInningsNumber === 1) {
    return {
      matchId: input.matchId,
      matchCycleId: input.cycleId,
      cycleNumber: input.cycleNumber,
      currentInnings: 1,
      currentOver,
      currentOverLocked: true,
      oversPerInnings: input.oversPerInnings,
      eligibleInnings: 2,
      eligibleOver: 1,
      isOpen: true,
      lockReason: null
    };
  }

  // Case D: Final over of innings 2 is already underway -> wait for next match cycle.
  return {
    matchId: input.matchId,
    matchCycleId: input.cycleId,
    cycleNumber: input.cycleNumber,
    currentInnings: input.activeInningsNumber,
    currentOver,
    currentOverLocked: true,
    oversPerInnings: input.oversPerInnings,
    eligibleInnings: null,
    eligibleOver: null,
    isOpen: false,
    lockReason: 'Final over of the match is underway; predictions reopen in the next cycle'
  };
}

export interface LeaderboardEntryInput {
  userId: string;
  name: string;
  totalPoints: number;
  correctCount: number;
  settledCount: number;
}

export interface RankedLeaderboardEntry extends LeaderboardEntryInput {
  rank: number;
}

/**
 * Deterministic leaderboard ranking:
 *   1. Higher totalPoints first
 *   2. Higher correctCount first
 *   3. Stable lexicographical userId ascending tie-breaker
 */
export function rankLeaderboard(entries: readonly LeaderboardEntryInput[]): RankedLeaderboardEntry[] {
  const sorted = [...entries].sort((a, b) => {
    if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
    if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
    return a.userId.localeCompare(b.userId);
  });

  return sorted.map((entry, idx) => ({
    rank: idx + 1,
    userId: entry.userId,
    name: entry.name,
    totalPoints: entry.totalPoints,
    correctCount: entry.correctCount,
    settledCount: entry.settledCount
  }));
}
