import { describe, expect, it } from 'vitest';
import { InProcessMatchEventBus, type DomainMatchEvent } from '../../backend/src/cricket/events';
import { PrismaMatchRepository } from '../../backend/src/repositories/match.repository';
import { MatchService } from '../../backend/src/services/match.service';

// Runs strictly against an isolated test schema (e.g. ?schema=krikbuzz_test) — NEVER production public schema!
const dbUrl = process.env.TEST_DATABASE_URL || '';
const isIsolatedTestDb =
  process.env.RUN_DB_TESTS === 'true' &&
  dbUrl.startsWith('postgres') &&
  dbUrl.includes('schema=krikbuzz_test');

describe.skipIf(!isIsolatedTestDb)(
  'Phase 2 Simulation PostgreSQL Integration (isolated schema only)',
  () => {
    it('handles concurrent simulation safely, rolls back on error, preserves restart continuity, and completes a full looping match cycle', async () => {
      const { PrismaClient } = await import('@prisma/client');
      const prisma = new PrismaClient({ datasources: { db: { url: dbUrl } } });
      const events: DomainMatchEvent[] = [];
      const bus = new InProcessMatchEventBus();
      bus.subscribe((evt) => {
        events.push(evt);
      });

      const repo = new PrismaMatchRepository(prisma);
      const service = new MatchService({ matchRepository: repo, eventPublisher: bus });

      try {
        const before = await repo.getMatchSummaryById('demo');
        expect(before).not.toBeNull();
        const startSeq = before!.currentSeq;

        // 1. Transaction rollback safety: forced error inside transaction commits NOTHING and publishes NO events.
        const eventsBeforeRollback = events.length;
        await expect(
          service.simulateOneDelivery('demo', {
            forcedOutcome: {
              kind: 'four',
              runsOffBat: 4,
              extraRuns: 0,
              totalRuns: 4,
              runningRunsForStrike: 0,
              extraType: 'none',
              isLegal: true,
              isWicket: false,
              wicketType: null
            },
            beforeCommitHook: () => {
              throw new Error('Injected fault before commit');
            }
          })
        ).rejects.toThrow('Injected fault before commit');

        const afterRollback = await repo.getMatchSummaryById('demo');
        expect(afterRollback!.currentSeq).toBe(startSeq);
        expect(events.length).toBe(eventsBeforeRollback);

        // 2. Concurrent simulation safety: 6 simultaneous calls must produce 6 unique contiguous sequences.
        const concurrentResults = await Promise.all(
          Array.from({ length: 6 }, () =>
            service.simulateOneDelivery('demo', {
              forcedOutcome: {
                kind: 'single',
                runsOffBat: 1,
                extraRuns: 0,
                totalRuns: 1,
                runningRunsForStrike: 1,
                extraType: 'none',
                isLegal: true,
                isWicket: false,
                wicketType: null
              }
            })
          )
        );

        const seqs = concurrentResults.map((r) => r.ball.seq).sort((a, b) => a - b);
        expect(seqs).toEqual([
          startSeq + 1,
          startSeq + 2,
          startSeq + 3,
          startSeq + 4,
          startSeq + 5,
          startSeq + 6
        ]);

        // 3. Unique (matchId, seq) constraint enforced directly by PostgreSQL.
        const firstBall = await prisma.ball.findFirstOrThrow({
          where: { matchId: 'demo', seq: startSeq + 1 }
        });
        await expect(
          prisma.ball.create({
            data: {
              matchId: firstBall.matchId,
              matchCycleId: firstBall.matchCycleId,
              inningsId: firstBall.inningsId,
              seq: firstBall.seq,
              inningsNumber: firstBall.inningsNumber,
              overNumber: firstBall.overNumber,
              ballInOver: firstBall.ballInOver,
              batterId: firstBall.batterId,
              nonStrikerId: firstBall.nonStrikerId,
              bowlerId: firstBall.bowlerId
            }
          })
        ).rejects.toMatchObject({ code: 'P2002' });

        // 4. Restart recovery: brand new repository/service instances resume seamlessly at seq + 1.
        const restartedRepo = new PrismaMatchRepository(prisma);
        const restartedService = new MatchService({
          matchRepository: restartedRepo,
          eventPublisher: bus
        });
        const resumed = await restartedService.simulateOneDelivery('demo', {
          forcedOutcome: {
            kind: 'dot',
            runsOffBat: 0,
            extraRuns: 0,
            totalRuns: 0,
            runningRunsForStrike: 0,
            extraType: 'none',
            isLegal: true,
            isWicket: false,
            wicketType: null
          }
        });
        expect(resumed.ball.seq).toBe(startSeq + 7);

        // 5. Accelerated full match cycle completion -> next cycle starts automatically, seq never resets.
        // Drive remaining Innings 1 to completion via 10 wickets (after existing singles/dots so target > 1),
        // then win Innings 2 chase via sixes, verifying Cycle 2 starts with monotonic seq and id "demo".
        const initialCycleNumber = resumed.ball.cycleNumber;
        const startedInInnings1 = resumed.ball.innings === 1;
        let currentCycleNumber = initialCycleNumber;
        let steps = 0;
        let sawCycleCompletedEvent = false;
        let sawInnings1Completed = !startedInInnings1;
        let lastSeq = resumed.ball.seq;

        while (currentCycleNumber === initialCycleNumber && steps < 40) {
          const outcome = await restartedService.simulateOneDelivery('demo', {
            forcedOutcome: sawInnings1Completed
              ? {
                  kind: 'six',
                  runsOffBat: 6,
                  extraRuns: 0,
                  totalRuns: 6,
                  runningRunsForStrike: 0,
                  extraType: 'none',
                  isLegal: true,
                  isWicket: false,
                  wicketType: null
                }
              : {
                  kind: 'wicket',
                  runsOffBat: 0,
                  extraRuns: 0,
                  totalRuns: 0,
                  runningRunsForStrike: 0,
                  extraType: 'none',
                  isLegal: true,
                  isWicket: true,
                  wicketType: 'bowled'
                }
          });
          expect(outcome.ball.seq).toBe(lastSeq + 1);
          lastSeq = outcome.ball.seq;
          steps += 1;
          if (outcome.events.some((e) => e.type === 'innings_completed' && e.inningsNumber === 1)) {
            sawInnings1Completed = true;
          }
          if (outcome.events.some((e) => e.type === 'match_cycle_completed')) {
            sawCycleCompletedEvent = true;
            currentCycleNumber = outcome.match.currentCycle!.cycleNumber;
          }
        }

        expect(sawInnings1Completed).toBe(true);
        expect(sawCycleCompletedEvent).toBe(true);
        expect(currentCycleNumber).toBe(initialCycleNumber + 1);

        // Verify next ball in new cycle keeps monotonically increasing seq and retains id "demo".
        const firstBallNextCycle = await restartedService.simulateOneDelivery('demo', {
          rand: () => 0.1
        });
        expect(firstBallNextCycle.ball.matchId).toBe('demo');
        expect(firstBallNextCycle.ball.cycleNumber).toBe(initialCycleNumber + 1);
        expect(firstBallNextCycle.ball.innings).toBe(1);
        expect(firstBallNextCycle.ball.over).toBe(1);
        expect(firstBallNextCycle.ball.seq).toBe(lastSeq + 1);

        // Verify every committed ball in DB is returned in strict ascending sequence order.
        const allBalls = await restartedRepo.getBallsSince('demo', startSeq);
        expect(allBalls).not.toBeNull();
        for (let i = 1; i < allBalls!.length; i++) {
          expect(allBalls![i]!.seq).toBe(allBalls![i - 1]!.seq + 1);
        }

        // Verify lifecycle events were published.
        expect(events.some((e) => e.type === 'over_started')).toBe(true);
        expect(events.some((e) => e.type === 'over_completed')).toBe(true);
        expect(events.some((e) => e.type === 'innings_completed')).toBe(true);
        expect(events.some((e) => e.type === 'match_cycle_completed')).toBe(true);
      } finally {
        await prisma.$disconnect();
      }
    }, 180_000);
  }
);
