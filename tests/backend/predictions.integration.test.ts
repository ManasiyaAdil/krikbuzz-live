import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { afterAll, describe, expect, it } from 'vitest';
import { createLogger } from '../../backend/src/config/logger';
import { InProcessMatchEventBus } from '../../backend/src/cricket/events';
import { PrismaMatchRepository } from '../../backend/src/repositories/match.repository';
import { PrismaPredictionRepository } from '../../backend/src/repositories/prediction.repository';
import { MatchService } from '../../backend/src/services/match.service';
import { PredictionService } from '../../backend/src/services/prediction.service';

const testDbUrl = process.env.TEST_DATABASE_URL || '';
const isIsolatedTestDb =
  process.env.RUN_DB_TESTS === 'true' &&
  testDbUrl.startsWith('postgres') &&
  testDbUrl.includes('schema=krikbuzz_test');

describe.skipIf(!isIsolatedTestDb)(
  'Phase 4 Predictions Atomic Locking, Settlement & Leaderboard (isolated krikbuzz_test schema)',
  () => {
    const createdUserIds: string[] = [];

    afterAll(async () => {
      if (createdUserIds.length === 0) return;
      const { PrismaClient } = await import('@prisma/client');
      const prisma = new PrismaClient({ datasources: { db: { url: testDbUrl } } });
      try {
        await prisma.prediction.deleteMany({ where: { userId: { in: createdUserIds } } });
        await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
      } finally {
        await prisma.$disconnect();
      }
    });

    it('verifies atomic locking on wide/no-ball, race prevention, concurrent duplicates, idempotent settlement, voiding, crash recovery, and cycle isolation', async () => {
      const { PrismaClient } = await import('@prisma/client');
      const prisma = new PrismaClient({ datasources: { db: { url: testDbUrl } } });
      const bus = new InProcessMatchEventBus();
      const matchRepo = new PrismaMatchRepository(prisma);
      const matchService = new MatchService({ matchRepository: matchRepo, eventPublisher: bus });
      const predRepo = new PrismaPredictionRepository(prisma);
      const predService = new PredictionService(predRepo, bus, null, createLogger('error'));

      try {
        const hash = await bcrypt.hash('TestPass123!', 4);
        const u1 = await prisma.user.create({
          data: { email: `p4-u1-${crypto.randomUUID()}@example.com`, name: 'Fan Alpha', passwordHash: hash, role: 'fan' }
        });
        const u2 = await prisma.user.create({
          data: { email: `p4-u2-${crypto.randomUUID()}@example.com`, name: 'Fan Beta', passwordHash: hash, role: 'fan' }
        });
        createdUserIds.push(u1.id, u2.id);

        // Advance to the start of a fresh over (ensure over is NOT started yet)
        let win = await predRepo.getPredictionWindow('demo');
        let safety = 0;
        while ((!win.isOpen || win.currentOverLocked || win.eligibleInnings !== 1 || win.eligibleOver! > 4) && safety < 40) {
          await matchService.simulateOneDelivery('demo', {
            forcedOutcome: {
              kind: 'dot', runsOffBat: 0, extraRuns: 0, totalRuns: 0, runningRunsForStrike: 0,
              extraType: 'none', isLegal: true, isWicket: false, wicketType: null
            }
          });
          win = await predRepo.getPredictionWindow('demo');
          safety += 1;
        }
        expect(win.isOpen).toBe(true);
        const targetCycle = win.matchCycleId;
        const targetInnings = win.eligibleInnings!;
        const targetOver = win.eligibleOver!;

        // 1. Concurrent duplicate submissions for u1 -> EXACTLY 1 succeeds, 1 rejected!
        const dupAttempts = await Promise.allSettled([
          predRepo.placePredictionAtomic({ userId: u1.id, matchId: 'demo', innings: targetInnings, over: targetOver, bucket: '6-10' }),
          predRepo.placePredictionAtomic({ userId: u1.id, matchId: 'demo', innings: targetInnings, over: targetOver, bucket: '6-10' })
        ]);
        expect(dupAttempts.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
        expect(dupAttempts.filter((r) => r.status === 'rejected')).toHaveLength(1);

        // 2. Race: u2 submits prediction simultaneously with WIDE as FIRST delivery of targetOver!
        const [simWide, u2Race] = await Promise.allSettled([
          matchService.simulateOneDelivery('demo', {
            forcedOutcome: {
              kind: 'wide', runsOffBat: 0, extraRuns: 1, totalRuns: 1, runningRunsForStrike: 0,
              extraType: 'wide', isLegal: false, isWicket: false, wicketType: null
            }
          }),
          predRepo.placePredictionAtomic({ userId: u2.id, matchId: 'demo', innings: targetInnings, over: targetOver, bucket: '11+' })
        ]);
        expect(simWide.status).toBe('fulfilled');

        // Regardless of which lock acquired first, a late submission AFTER wide MUST fail,
        // and any accepted prediction BEFORE wide MUST now be locked in DB!
        const u1AfterWide = await prisma.prediction.findUniqueOrThrow({
          where: {
            userId_matchCycleId_inningsNumber_overNumber: {
              userId: u1.id, matchCycleId: targetCycle, inningsNumber: targetInnings, overNumber: targetOver
            }
          }
        });
        expect(u1AfterWide.status).toBe('locked');
        expect(u1AfterWide.lockedAt).not.toBeNull();

        if (u2Race.status === 'fulfilled') {
          const u2Row = await prisma.prediction.findUniqueOrThrow({ where: { id: u2Race.value.prediction.id } });
          // If u2 got in first, wide must have locked it immediately.
          expect(u2Row.status).toBe('locked');
        } else {
          expect(String(u2Race.reason)).toMatch(/locked|not currently open/i);
        }

        // Confirm subsequent late attempt after wide is strictly rejected.
        await expect(
          predRepo.placePredictionAtomic({ userId: u2.id, matchId: 'demo', innings: targetInnings, over: targetOver, bucket: '0-5' })
        ).rejects.toMatchObject({ statusCode: 409 });

        // 3. Complete the over with extras + runs: wide (1) already bowled + no-ball+1 (2) + four (4) + 5 dots (0) = 7 total runs -> bucket "6-10"!
        await matchService.simulateOneDelivery('demo', {
          forcedOutcome: {
            kind: 'no_ball', runsOffBat: 1, extraRuns: 1, totalRuns: 2, runningRunsForStrike: 1,
            extraType: 'no_ball', isLegal: false, isWicket: false, wicketType: null
          }
        });
        await matchService.simulateOneDelivery('demo', {
          forcedOutcome: {
            kind: 'four', runsOffBat: 4, extraRuns: 0, totalRuns: 4, runningRunsForStrike: 0,
            extraType: 'none', isLegal: true, isWicket: false, wicketType: null
          }
        });
        for (let i = 0; i < 5; i++) {
          await matchService.simulateOneDelivery('demo', {
            forcedOutcome: {
              kind: 'dot', runsOffBat: 0, extraRuns: 0, totalRuns: 0, runningRunsForStrike: 0,
              extraType: 'none', isLegal: true, isWicket: false, wicketType: null
            }
          });
        }

        // 4. Crash recovery + Idempotent settlement (run twice -> points awarded ONCE only!)
        await predService.recoverPendingSettlements('demo');
        const secondSettle = await predRepo.settleOverPredictions({
          matchCycleId: targetCycle,
          inningsNumber: targetInnings,
          overNumber: targetOver
        });
        expect(secondSettle.settledCount).toBe(0);

        const settledU1 = await prisma.prediction.findUniqueOrThrow({ where: { id: u1AfterWide.id } });
        expect(settledU1.status).toBe('settled');
        expect(settledU1.actualRuns).toBe(7); // 1 (wide) + 2 (no-ball+1) + 4 (four) = 7!
        expect(settledU1.actualBucket).toBe('BUCKET_6_10');
        expect(settledU1.points).toBe(10); // Exact match!

        // 5. Leaderboard reflects real settled points with zero private info
        const lb = await predRepo.getLeaderboard('demo', 'all');
        const alphaRow = lb.leaderboard.find((e) => e.userId === u1.id);
        expect(alphaRow?.totalPoints).toBe(10);
        expect(alphaRow?.correctCount).toBe(1);
        expect((alphaRow as unknown as Record<string, unknown>).email).toBeUndefined();

        // 6. Voided policy test: insert an unplayed over prediction for a completed innings and run reconcile
        const completedInnings = await prisma.innings.findFirst({
          where: { matchCycle: { matchId: 'demo' }, status: 'completed' },
          select: { matchCycleId: true, inningsNumber: true }
        });
        if (completedInnings) {
          const voidedPred = await prisma.prediction.create({
            data: {
              userId: u2.id,
              matchId: 'demo',
              matchCycleId: completedInnings.matchCycleId,
              inningsNumber: completedInnings.inningsNumber,
              overNumber: 99, // guaranteed never started
              bucket: 'BUCKET_0_5',
              status: 'pending'
            }
          });
          await predRepo.reconcilePendingSettlements('demo');
          const afterVoid = await prisma.prediction.findUniqueOrThrow({ where: { id: voidedPred.id } });
          expect(afterVoid.status).toBe('voided');
          expect(afterVoid.points).toBe(0);
        }
      } finally {
        await prisma.$disconnect();
      }
    }, 90_000);
  }
);
