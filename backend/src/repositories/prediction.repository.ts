import {
  InningsStatus,
  PredictionStatus,
  type PrismaClient
} from '@prisma/client';
import { getCurrentOverNumber } from '../cricket/rules';
import {
  bucketEnumToLabel,
  bucketLabelToEnum,
  calculateActualBucket,
  calculatePredictionPoints,
  computePredictionWindow,
  rankLeaderboard,
  type BucketLabel,
  type PredictionWindowInfo,
  type RankedLeaderboardEntry
} from '../predictions/rules';
import { Errors } from '../utils/errors';

export interface PredictionDTO {
  id: string;
  matchId: string;
  matchCycleId: string;
  cycleNumber: number;
  innings: number;
  over: number;
  bucket: BucketLabel;
  status: PredictionStatus;
  actualRuns: number | null;
  actualBucket: BucketLabel | null;
  points: number | null;
  createdAt: string;
  lockedAt: string | null;
  settledAt: string | null;
}

export interface SettlementSummary {
  settledCount: number;
  voidedCount: number;
}

function isPrismaUniqueError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}

export class PrismaPredictionRepository {
  constructor(private readonly prisma: PrismaClient) {}

  private mapPrediction(p: {
    id: string;
    matchId: string;
    matchCycleId: string;
    inningsNumber: number;
    overNumber: number;
    bucket: 'BUCKET_0_5' | 'BUCKET_6_10' | 'BUCKET_11_PLUS';
    status: PredictionStatus;
    actualRuns: number | null;
    actualBucket: 'BUCKET_0_5' | 'BUCKET_6_10' | 'BUCKET_11_PLUS' | null;
    points: number | null;
    createdAt: Date;
    lockedAt: Date | null;
    settledAt: Date | null;
    matchCycle: { cycleNumber: number };
  }): PredictionDTO {
    return {
      id: p.id,
      matchId: p.matchId,
      matchCycleId: p.matchCycleId,
      cycleNumber: p.matchCycle.cycleNumber,
      innings: p.inningsNumber,
      over: p.overNumber,
      bucket: bucketEnumToLabel(p.bucket),
      status: p.status,
      actualRuns: p.actualRuns,
      actualBucket: p.actualBucket ? bucketEnumToLabel(p.actualBucket) : null,
      points: p.points,
      createdAt: p.createdAt.toISOString(),
      lockedAt: p.lockedAt ? p.lockedAt.toISOString() : null,
      settledAt: p.settledAt ? p.settledAt.toISOString() : null
    };
  }

  async getPredictionWindow(matchId: string): Promise<PredictionWindowInfo> {
    const match = await this.prisma.match.findUnique({
      where: { id: matchId },
      include: {
        activeCycle: {
          include: {
            innings: { orderBy: { inningsNumber: 'asc' } }
          }
        }
      }
    });

    if (!match || !match.activeCycle) {
      throw Errors.notFound(`Match "${matchId}" not found`);
    }

    const cycle = match.activeCycle;
    const activeInnings =
      cycle.innings.find((inn) => inn.status === InningsStatus.in_progress) ??
      cycle.innings.find((inn) => inn.status === InningsStatus.pending) ??
      cycle.innings[cycle.innings.length - 1];

    if (!activeInnings) {
      throw Errors.conflict('No active innings available for match');
    }

    const currentOver = Math.min(
      match.oversPerInnings,
      getCurrentOverNumber(activeInnings.legalBalls)
    );
    const firstBallInCurrentOver = await this.prisma.ball.findFirst({
      where: {
        inningsId: activeInnings.id,
        overNumber: currentOver
      },
      select: { id: true }
    });

    return computePredictionWindow({
      matchId: match.id,
      matchStatus: match.status,
      cycleId: cycle.id,
      cycleNumber: cycle.cycleNumber,
      oversPerInnings: match.oversPerInnings,
      activeInningsNumber: activeInnings.inningsNumber,
      activeInningsStatus: activeInnings.status,
      activeInningsLegalBalls: activeInnings.legalBalls,
      hasStartedCurrentOver: Boolean(firstBallInCurrentOver)
    });
  }

  /**
   * Atomically submits a prediction under the EXACT SAME PostgreSQL row lock
   * (`SELECT id FROM matches WHERE id = $1 FOR UPDATE`) used by the simulator.
   * Eliminates the race between prediction acceptance and over-start locking.
   */
  async placePredictionAtomic(params: {
    userId: string;
    matchId: string;
    innings: number;
    over: number;
    bucket: BucketLabel;
    expectedCycleNumber?: number;
  }): Promise<{ prediction: PredictionDTO; window: PredictionWindowInfo }> {
    return this.prisma.$transaction(
      async (tx) => {
        // 1. Lock match row (identical lock order as simulateOneDelivery -> zero deadlocks).
        const locked = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM matches WHERE id = ${params.matchId} FOR UPDATE
        `;
        if (locked.length === 0) {
          throw Errors.notFound(`Match "${params.matchId}" not found`);
        }

        // 2. Read authoritative current match, active cycle, and innings.
        const match = await tx.match.findUniqueOrThrow({
          where: { id: params.matchId },
          include: {
            activeCycle: {
              include: {
                innings: { orderBy: { inningsNumber: 'asc' } }
              }
            }
          }
        });

        const cycle = match.activeCycle;
        if (!cycle) {
          throw Errors.conflict('No active match cycle available for predictions', 'NO_ACTIVE_CYCLE');
        }

        if (
          params.expectedCycleNumber !== undefined &&
          params.expectedCycleNumber !== cycle.cycleNumber
        ) {
          throw Errors.conflict(
            `Match rolled over to cycle #${cycle.cycleNumber}; please refresh and try again`,
            'CYCLE_CHANGED'
          );
        }

        if (params.over > match.oversPerInnings) {
          throw Errors.badRequest(
            `Target over must be between 1 and ${match.oversPerInnings} for this match format`
          );
        }

        const targetInnings = cycle.innings.find((inn) => inn.inningsNumber === params.innings);
        if (!targetInnings) {
          throw Errors.badRequest(`Innings ${params.innings} does not exist for this match`);
        }

        const activeInnings =
          cycle.innings.find((inn) => inn.status === InningsStatus.in_progress) ??
          cycle.innings.find((inn) => inn.status === InningsStatus.pending) ??
          cycle.innings[cycle.innings.length - 1]!;

        const currentOver = Math.min(
          match.oversPerInnings,
          getCurrentOverNumber(activeInnings.legalBalls)
        );
        const firstBallInCurrentOver = await tx.ball.findFirst({
          where: {
            inningsId: activeInnings.id,
            overNumber: currentOver
          },
          select: { id: true }
        });

        const window = computePredictionWindow({
          matchId: match.id,
          matchStatus: match.status,
          cycleId: cycle.id,
          cycleNumber: cycle.cycleNumber,
          oversPerInnings: match.oversPerInnings,
          activeInningsNumber: activeInnings.inningsNumber,
          activeInningsStatus: activeInnings.status,
          activeInningsLegalBalls: activeInnings.legalBalls,
          hasStartedCurrentOver: Boolean(firstBallInCurrentOver)
        });

        // 3. Explicitly check if requested target over has already started/completed.
        const targetStartedBall = await tx.ball.findFirst({
          where: {
            inningsId: targetInnings.id,
            overNumber: params.over
          },
          select: { id: true }
        });
        if (targetStartedBall || targetInnings.status === InningsStatus.completed) {
          throw Errors.conflict(
            `Predictions are locked: innings ${params.innings}, over ${params.over} has already started or completed`,
            'PREDICTION_LOCKED'
          );
        }

        // 4. Enforce exact eligible next-over window (rejects distant future overs).
        if (
          !window.isOpen ||
          window.eligibleInnings !== params.innings ||
          window.eligibleOver !== params.over
        ) {
          const hint = window.isOpen
            ? `Currently eligible target is innings ${window.eligibleInnings}, over ${window.eligibleOver}`
            : window.lockReason ?? 'Prediction window is currently closed';
          throw Errors.conflict(
            `Innings ${params.innings}, over ${params.over} is not currently open for predictions. ${hint}`,
            'OVER_NOT_ELIGIBLE'
          );
        }

        // 5. Check existing uniqueness (backed by DB unique constraint as well).
        const existing = await tx.prediction.findUnique({
          where: {
            userId_matchCycleId_inningsNumber_overNumber: {
              userId: params.userId,
              matchCycleId: cycle.id,
              inningsNumber: params.innings,
              overNumber: params.over
            }
          },
          select: { id: true }
        });
        if (existing) {
          throw Errors.conflict(
            `You have already predicted innings ${params.innings}, over ${params.over} in cycle #${cycle.cycleNumber}`,
            'DUPLICATE_PREDICTION'
          );
        }

        // 6. Persist pending prediction atomically.
        try {
          const created = await tx.prediction.create({
            data: {
              userId: params.userId,
              matchId: match.id,
              matchCycleId: cycle.id,
              inningsNumber: params.innings,
              overNumber: params.over,
              bucket: bucketLabelToEnum(params.bucket),
              status: PredictionStatus.pending
            },
            include: {
              matchCycle: { select: { cycleNumber: true } }
            }
          });

          return {
            prediction: this.mapPrediction(created),
            window
          };
        } catch (error) {
          if (isPrismaUniqueError(error)) {
            throw Errors.conflict(
              `You have already predicted innings ${params.innings}, over ${params.over} in cycle #${cycle.cycleNumber}`,
              'DUPLICATE_PREDICTION'
            );
          }
          throw error;
        }
      },
      { maxWait: 15_000, timeout: 20_000 }
    );
  }

  /**
   * Idempotently settles predictions for a completed over (including incomplete final overs
   * terminated early by all-out or chase win).
   */
  async settleOverPredictions(params: {
    matchCycleId: string;
    inningsNumber: number;
    overNumber: number;
  }): Promise<SettlementSummary> {
    return this.prisma.$transaction(async (tx) => {
      const openPredictions = await tx.prediction.findMany({
        where: {
          matchCycleId: params.matchCycleId,
          inningsNumber: params.inningsNumber,
          overNumber: params.overNumber,
          status: { in: [PredictionStatus.pending, PredictionStatus.locked] }
        }
      });

      if (openPredictions.length === 0) {
        return { settledCount: 0, voidedCount: 0 };
      }

      const overBalls = await tx.ball.findMany({
        where: {
          matchCycleId: params.matchCycleId,
          inningsNumber: params.inningsNumber,
          overNumber: params.overNumber
        },
        select: { totalRuns: true }
      });

      const now = new Date();

      // If no deliveries occurred in this over (unplayed), void instead of marking wrong.
      if (overBalls.length === 0) {
        const res = await tx.prediction.updateMany({
          where: {
            matchCycleId: params.matchCycleId,
            inningsNumber: params.inningsNumber,
            overNumber: params.overNumber,
            status: { in: [PredictionStatus.pending, PredictionStatus.locked] }
          },
          data: {
            status: PredictionStatus.voided,
            points: 0,
            settledAt: now
          }
        });
        return { settledCount: 0, voidedCount: res.count };
      }

      const actualRuns = overBalls.reduce((sum, b) => sum + b.totalRuns, 0);
      const actualBucketLabel = calculateActualBucket(actualRuns);
      const actualBucketEnum = bucketLabelToEnum(actualBucketLabel);

      let settledCount = 0;
      for (const pred of openPredictions) {
        const predLabel = bucketEnumToLabel(pred.bucket);
        const { points } = calculatePredictionPoints(predLabel, actualBucketLabel);

        // Conditional update guarantees strict idempotency even under concurrent settlement calls.
        const updated = await tx.prediction.updateMany({
          where: {
            id: pred.id,
            status: { in: [PredictionStatus.pending, PredictionStatus.locked] }
          },
          data: {
            status: PredictionStatus.settled,
            actualRuns,
            actualBucket: actualBucketEnum,
            points,
            settledAt: now
          }
        });
        settledCount += updated.count;
      }

      return { settledCount, voidedCount: 0 };
    });
  }

  /**
   * Durable crash-recovery & early-innings-termination sweep:
   * Settles any pending/locked prediction whose over has completed OR whose innings completed,
   * and voids any prediction for an over that never started in a completed innings.
   */
  async reconcilePendingSettlements(matchId: string): Promise<SettlementSummary> {
    const candidates = await this.prisma.prediction.findMany({
      where: {
        matchId,
        status: { in: [PredictionStatus.pending, PredictionStatus.locked] }
      },
      select: {
        matchCycleId: true,
        inningsNumber: true,
        overNumber: true
      },
      distinct: ['matchCycleId', 'inningsNumber', 'overNumber']
    });

    if (candidates.length === 0) {
      return { settledCount: 0, voidedCount: 0 };
    }

    let settledCount = 0;
    let voidedCount = 0;

    for (const target of candidates) {
      const innings = await this.prisma.innings.findUnique({
        where: {
          matchCycleId_inningsNumber: {
            matchCycleId: target.matchCycleId,
            inningsNumber: target.inningsNumber
          }
        },
        select: { status: true, legalBalls: true }
      });

      if (!innings) continue;

      const overLegalBalls = await this.prisma.ball.count({
        where: {
          matchCycleId: target.matchCycleId,
          inningsNumber: target.inningsNumber,
          overNumber: target.overNumber,
          isLegal: true
        }
      });

      const overComplete = overLegalBalls >= 6 || innings.status === InningsStatus.completed;
      if (!overComplete) continue;

      const res = await this.settleOverPredictions(target);
      settledCount += res.settledCount;
      voidedCount += res.voidedCount;
    }

    return { settledCount, voidedCount };
  }

  async getUserPredictions(matchId: string, userId: string): Promise<{
    predictions: PredictionDTO[];
    totalPoints: number;
    correctCount: number;
    settledCount: number;
  }> {
    const rows = await this.prisma.prediction.findMany({
      where: { matchId, userId },
      orderBy: [{ createdAt: 'desc' }],
      take: 100,
      include: {
        matchCycle: { select: { cycleNumber: true } }
      }
    });

    const predictions = rows.map((r) => this.mapPrediction(r));
    let totalPoints = 0;
    let correctCount = 0;
    let settledCount = 0;

    for (const p of predictions) {
      if (p.status === PredictionStatus.settled) {
        settledCount += 1;
        totalPoints += p.points ?? 0;
        if (p.points === 10) correctCount += 1;
      }
    }

    return { predictions, totalPoints, correctCount, settledCount };
  }

  /**
   * Public leaderboard aggregated strictly from settled predictions.
   * Never exposes emails, password hashes, tokens, or private fields.
   */
  async getLeaderboard(
    matchId: string,
    scope: 'all' | 'current' = 'all'
  ): Promise<{
    scope: 'all' | 'current';
    cycleNumber: number | null;
    leaderboard: RankedLeaderboardEntry[];
  }> {
    const match = await this.prisma.match.findUnique({
      where: { id: matchId },
      select: {
        id: true,
        activeCycleId: true,
        activeCycle: { select: { cycleNumber: true } }
      }
    });

    if (!match) {
      throw Errors.notFound(`Match "${matchId}" not found`);
    }

    const settledRows = await this.prisma.prediction.findMany({
      where: {
        matchId,
        status: PredictionStatus.settled,
        ...(scope === 'current' && match.activeCycleId
          ? { matchCycleId: match.activeCycleId }
          : {})
      },
      select: {
        userId: true,
        points: true,
        user: {
          select: { name: true }
        }
      }
    });

    const byUser = new Map<
      string,
      { userId: string; name: string; totalPoints: number; correctCount: number; settledCount: number }
    >();

    for (const row of settledRows) {
      let entry = byUser.get(row.userId);
      if (!entry) {
        entry = {
          userId: row.userId,
          name: row.user.name,
          totalPoints: 0,
          correctCount: 0,
          settledCount: 0
        };
        byUser.set(row.userId, entry);
      }
      entry.totalPoints += row.points ?? 0;
      entry.settledCount += 1;
      if (row.points === 10) entry.correctCount += 1;
    }

    return {
      scope,
      cycleNumber: scope === 'current' ? match.activeCycle?.cycleNumber ?? null : null,
      leaderboard: rankLeaderboard(Array.from(byUser.values()))
    };
  }
}
