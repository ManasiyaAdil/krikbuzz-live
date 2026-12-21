import { describe, expect, it } from 'vitest';
import {
  calculateActualBucket,
  calculatePredictionPoints,
  computePredictionWindow,
  rankLeaderboard
} from '../../backend/src/predictions/rules';

describe('Prediction Rules Engine (pure unit tests)', () => {
  it('maps boundary run totals accurately to 0-5, 6-10, and 11+', () => {
    expect(calculateActualBucket(0)).toBe('0-5');
    expect(calculateActualBucket(5)).toBe('0-5');
    expect(calculateActualBucket(6)).toBe('6-10');
    expect(calculateActualBucket(10)).toBe('6-10');
    expect(calculateActualBucket(11)).toBe('11+');
    expect(calculateActualBucket(24)).toBe('11+');
  });

  it('scores all 9 predicted-vs-actual bucket combinations (10 exact / 3 adjacent / 0 miss)', () => {
    expect(calculatePredictionPoints('0-5', '0-5')).toEqual({ points: 10, resultType: 'exact' });
    expect(calculatePredictionPoints('6-10', '0-5')).toEqual({ points: 3, resultType: 'adjacent' });
    expect(calculatePredictionPoints('11+', '0-5')).toEqual({ points: 0, resultType: 'miss' });

    expect(calculatePredictionPoints('0-5', '6-10')).toEqual({ points: 3, resultType: 'adjacent' });
    expect(calculatePredictionPoints('6-10', '6-10')).toEqual({ points: 10, resultType: 'exact' });
    expect(calculatePredictionPoints('11+', '6-10')).toEqual({ points: 3, resultType: 'adjacent' });

    expect(calculatePredictionPoints('0-5', '11+')).toEqual({ points: 0, resultType: 'miss' });
    expect(calculatePredictionPoints('6-10', '11+')).toEqual({ points: 3, resultType: 'adjacent' });
    expect(calculatePredictionPoints('11+', '11+')).toEqual({ points: 10, resultType: 'exact' });
  });

  it('computes authoritative next eligible prediction window across all match states', () => {
    const base = {
      matchId: 'demo',
      matchStatus: 'live' as const,
      cycleId: 'c1',
      cycleNumber: 1,
      oversPerInnings: 5
    };

    // Before Over 1 starts (no deliveries yet) -> Inn 1, Over 1 open
    const preOver1 = computePredictionWindow({
      ...base,
      activeInningsNumber: 1,
      activeInningsStatus: 'in_progress',
      activeInningsLegalBalls: 0,
      hasStartedCurrentOver: false
    });
    expect(preOver1.isOpen).toBe(true);
    expect(preOver1.currentOverLocked).toBe(false);
    expect(preOver1.eligibleInnings).toBe(1);
    expect(preOver1.eligibleOver).toBe(1);

    // First delivery (even a wide/no-ball with legalBalls === 0!) locks Over 1 -> Over 2 open
    const over1StartedByExtra = computePredictionWindow({
      ...base,
      activeInningsNumber: 1,
      activeInningsStatus: 'in_progress',
      activeInningsLegalBalls: 0,
      hasStartedCurrentOver: true
    });
    expect(over1StartedByExtra.currentOverLocked).toBe(true);
    expect(over1StartedByExtra.eligibleInnings).toBe(1);
    expect(over1StartedByExtra.eligibleOver).toBe(2);

    // Final over of innings 1 underway -> Innings 2, Over 1 open
    const finalInn1 = computePredictionWindow({
      ...base,
      activeInningsNumber: 1,
      activeInningsStatus: 'in_progress',
      activeInningsLegalBalls: 25,
      hasStartedCurrentOver: true
    });
    expect(finalInn1.isOpen).toBe(true);
    expect(finalInn1.eligibleInnings).toBe(2);
    expect(finalInn1.eligibleOver).toBe(1);

    // Final over of innings 2 underway -> closed until next cycle
    const finalInn2 = computePredictionWindow({
      ...base,
      activeInningsNumber: 2,
      activeInningsStatus: 'in_progress',
      activeInningsLegalBalls: 25,
      hasStartedCurrentOver: true
    });
    expect(finalInn2.isOpen).toBe(false);
    expect(finalInn2.eligibleInnings).toBeNull();
    expect(finalInn2.eligibleOver).toBeNull();

    // Completed match -> closed
    const done = computePredictionWindow({
      ...base,
      matchStatus: 'completed',
      activeInningsNumber: 2,
      activeInningsStatus: 'completed',
      activeInningsLegalBalls: 30,
      hasStartedCurrentOver: true
    });
    expect(done.isOpen).toBe(false);
  });

  it('ranks leaderboard deterministically (points DESC, correctCount DESC, userId ASC)', () => {
    const ranked = rankLeaderboard([
      { userId: 'u-b', name: 'Beta', totalPoints: 20, correctCount: 1, settledCount: 4 },
      { userId: 'u-c', name: 'Gamma', totalPoints: 20, correctCount: 2, settledCount: 2 },
      { userId: 'u-a', name: 'Alpha', totalPoints: 20, correctCount: 2, settledCount: 3 },
      { userId: 'u-d', name: 'Delta', totalPoints: 30, correctCount: 3, settledCount: 3 }
    ]);

    expect(ranked.map((r) => [r.rank, r.userId, r.totalPoints])).toEqual([
      [1, 'u-d', 30],
      [2, 'u-a', 20],
      [3, 'u-c', 20],
      [4, 'u-b', 20]
    ]);
  });
});
