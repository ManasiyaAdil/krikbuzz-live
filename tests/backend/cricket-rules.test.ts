import { describe, expect, it } from 'vitest';
import {
  applyDelivery,
  calculateEconomyRate,
  calculateRequiredRunRate,
  calculateRunRate,
  calculateStrikeRate,
  formatOvers,
  generateDeliveryOutcome,
  getCurrentOverNumber,
  selectNextBowler,
  type ScoringSnapshot,
  type SimulatedDeliveryOutcome
} from '../../backend/src/cricket/rules';
import {
  computeBattingStats,
  computeBowlingStats,
  type BallStatInput,
  type PlayerInfo
} from '../../backend/src/cricket/stats';

function makeState(overrides?: Partial<ScoringSnapshot>): ScoringSnapshot {
  return {
    totalRuns: 0,
    wickets: 0,
    legalBalls: 0,
    extras: 0,
    wides: 0,
    noBalls: 0,
    oversPerInnings: 5,
    targetRuns: null,
    strikerId: 'p1',
    nonStrikerId: 'p2',
    currentBowlerId: 'b1',
    ...overrides
  };
}

const battingOrder = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9', 'p10', 'p11'];
const bowlers = ['b1', 'b2', 'b3'];

describe('Cricket Rules Engine (pure unit tests)', () => {
  it('formats overs using legal balls modulo 6 (never decimal fraction)', () => {
    expect(formatOvers(0)).toBe('0.0');
    expect(formatOvers(1)).toBe('0.1');
    expect(formatOvers(5)).toBe('0.5');
    expect(formatOvers(6)).toBe('1.0');
    expect(formatOvers(17)).toBe('2.5');
    expect(formatOvers(30)).toBe('5.0');
  });

  it('computes CRR, RRR, SR, and Economy safely including zero denominators', () => {
    expect(calculateRunRate(0, 0)).toBe(0);
    expect(calculateRunRate(24, 0)).toBe(0);
    expect(calculateRunRate(36, 18)).toBe(12);
    expect(calculateRunRate(17, 17)).toBe(6);

    expect(calculateRequiredRunRate(null, 10, 12)).toBeNull();
    expect(calculateRequiredRunRate(50, 50, 6)).toBe(0);
    expect(calculateRequiredRunRate(50, 30, 0)).toBeNull();
    expect(calculateRequiredRunRate(50, 38, 12)).toBe(6);

    expect(calculateStrikeRate(0, 0)).toBe(0);
    expect(calculateStrikeRate(15, 10)).toBe(150);

    expect(calculateEconomyRate(0, 0)).toBe(0);
    expect(calculateEconomyRate(18, 12)).toBe(9);
  });

  it('tracks 1-based prediction/over numbering accurately', () => {
    expect(getCurrentOverNumber(0)).toBe(1);
    expect(getCurrentOverNumber(5)).toBe(1);
    expect(getCurrentOverNumber(6)).toBe(2);
    expect(getCurrentOverNumber(29)).toBe(5);
  });

  it('handles legal runs and odd-run strike rotation', () => {
    const single: SimulatedDeliveryOutcome = {
      kind: 'single',
      runsOffBat: 1,
      extraRuns: 0,
      totalRuns: 1,
      runningRunsForStrike: 1,
      extraType: 'none',
      isLegal: true,
      isWicket: false,
      wicketType: null
    };

    const res = applyDelivery({
      state: makeState(),
      outcome: single,
      battingOrderIds: battingOrder,
      dismissedIds: new Set(),
      bowlerPoolIds: bowlers,
      hadDeliveryInCurrentOver: false,
      battingTeamName: 'Deccan Volt',
      bowlingTeamName: 'Coastal Titans'
    });

    expect(res.nextTotalRuns).toBe(1);
    expect(res.nextLegalBalls).toBe(1);
    expect(res.overNumber).toBe(1);
    expect(res.ballInOver).toBe(1);
    expect(res.isFirstBallOfOver).toBe(true);
    expect(res.nextStrikerId).toBe('p2');
    expect(res.nextNonStrikerId).toBe('p1');
    expect(res.completedOver).toBe(false);
  });

  it('handles double, triple, four, and six boundaries cleanly', () => {
    const base = {
      battingOrderIds: battingOrder,
      dismissedIds: new Set<string>(),
      bowlerPoolIds: bowlers,
      hadDeliveryInCurrentOver: true,
      battingTeamName: 'Deccan Volt',
      bowlingTeamName: 'Coastal Titans'
    };

    const doubleRes = applyDelivery({
      ...base,
      state: makeState({ legalBalls: 1 }),
      outcome: {
        kind: 'double',
        runsOffBat: 2,
        extraRuns: 0,
        totalRuns: 2,
        runningRunsForStrike: 2,
        extraType: 'none',
        isLegal: true,
        isWicket: false,
        wicketType: null
      }
    });
    expect(doubleRes.nextStrikerId).toBe('p1'); // even runs: no swap

    const tripleRes = applyDelivery({
      ...base,
      state: makeState({ legalBalls: 1 }),
      outcome: {
        kind: 'triple',
        runsOffBat: 3,
        extraRuns: 0,
        totalRuns: 3,
        runningRunsForStrike: 3,
        extraType: 'none',
        isLegal: true,
        isWicket: false,
        wicketType: null
      }
    });
    expect(tripleRes.nextStrikerId).toBe('p2'); // odd runs: swap

    const fourRes = applyDelivery({
      ...base,
      state: makeState({ legalBalls: 1 }),
      outcome: {
        kind: 'four',
        runsOffBat: 4,
        extraRuns: 0,
        totalRuns: 4,
        runningRunsForStrike: 0,
        extraType: 'none',
        isLegal: true,
        isWicket: false,
        wicketType: null
      }
    });
    expect(fourRes.nextTotalRuns).toBe(4);
    expect(fourRes.nextStrikerId).toBe('p1');

    const sixRes = applyDelivery({
      ...base,
      state: makeState({ legalBalls: 1 }),
      outcome: {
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
    });
    expect(sixRes.nextTotalRuns).toBe(6);
    expect(sixRes.nextStrikerId).toBe('p1');
  });

  it('does not increment legal balls on wides or no-balls, and tracks extras', () => {
    const wideRes = applyDelivery({
      state: makeState({ legalBalls: 3, totalRuns: 5 }),
      outcome: {
        kind: 'wide',
        runsOffBat: 0,
        extraRuns: 1,
        totalRuns: 1,
        runningRunsForStrike: 0,
        extraType: 'wide',
        isLegal: false,
        isWicket: false,
        wicketType: null
      },
      battingOrderIds: battingOrder,
      dismissedIds: new Set(),
      bowlerPoolIds: bowlers,
      hadDeliveryInCurrentOver: true,
      battingTeamName: 'Deccan Volt',
      bowlingTeamName: 'Coastal Titans'
    });
    expect(wideRes.nextLegalBalls).toBe(3);
    expect(wideRes.ballInOver).toBe(0);
    expect(wideRes.nextTotalRuns).toBe(6);
    expect(wideRes.nextExtras).toBe(1);
    expect(wideRes.nextWides).toBe(1);
    expect(wideRes.nextStrikerId).toBe('p1');

    const nbRes = applyDelivery({
      state: makeState({ legalBalls: 3, totalRuns: 6, extras: 1, wides: 1 }),
      outcome: {
        kind: 'no_ball',
        runsOffBat: 1,
        extraRuns: 1,
        totalRuns: 2,
        runningRunsForStrike: 1,
        extraType: 'no_ball',
        isLegal: false,
        isWicket: false,
        wicketType: null
      },
      battingOrderIds: battingOrder,
      dismissedIds: new Set(),
      bowlerPoolIds: bowlers,
      hadDeliveryInCurrentOver: true,
      battingTeamName: 'Deccan Volt',
      bowlingTeamName: 'Coastal Titans'
    });
    expect(nbRes.nextLegalBalls).toBe(3);
    expect(nbRes.nextTotalRuns).toBe(8);
    expect(nbRes.nextExtras).toBe(2);
    expect(nbRes.nextNoBalls).toBe(1);
    expect(nbRes.nextStrikerId).toBe('p2'); // 1 run off bat swaps strike
  });

  it('rejects illegal wicket outcomes (e.g. wicket on no-ball)', () => {
    expect(() =>
      applyDelivery({
        state: makeState(),
        outcome: {
          kind: 'wicket',
          runsOffBat: 0,
          extraRuns: 1,
          totalRuns: 1,
          runningRunsForStrike: 0,
          extraType: 'no_ball',
          isLegal: false,
          isWicket: true,
          wicketType: 'bowled'
        },
        battingOrderIds: battingOrder,
        dismissedIds: new Set(),
        bowlerPoolIds: bowlers,
        hadDeliveryInCurrentOver: false,
        battingTeamName: 'Deccan Volt',
        bowlingTeamName: 'Coastal Titans'
      })
    ).toThrow(/Invalid outcome/);
  });

  it('brings next eligible batter on wicket and completes innings at 10 wickets', () => {
    const wicketOutcome: SimulatedDeliveryOutcome = {
      kind: 'wicket',
      runsOffBat: 0,
      extraRuns: 0,
      totalRuns: 0,
      runningRunsForStrike: 0,
      extraType: 'none',
      isLegal: true,
      isWicket: true,
      wicketType: 'bowled'
    };

    const res = applyDelivery({
      state: makeState({ wickets: 0, strikerId: 'p1', nonStrikerId: 'p2' }),
      outcome: wicketOutcome,
      battingOrderIds: battingOrder,
      dismissedIds: new Set(),
      bowlerPoolIds: bowlers,
      hadDeliveryInCurrentOver: false,
      battingTeamName: 'Deccan Volt',
      bowlingTeamName: 'Coastal Titans'
    });
    expect(res.nextWickets).toBe(1);
    expect(res.dismissedPlayerId).toBe('p1');
    expect(res.nextStrikerId).toBe('p3');
    expect(res.inningsCompleted).toBe(false);

    const allOut = applyDelivery({
      state: makeState({ wickets: 9, strikerId: 'p10', nonStrikerId: 'p11' }),
      outcome: wicketOutcome,
      battingOrderIds: battingOrder,
      dismissedIds: new Set(['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9']),
      bowlerPoolIds: bowlers,
      hadDeliveryInCurrentOver: true,
      battingTeamName: 'Deccan Volt',
      bowlingTeamName: 'Coastal Titans'
    });
    expect(allOut.nextWickets).toBe(10);
    expect(allOut.inningsCompleted).toBe(true);
    expect(allOut.completedOver).toBe(true);
    expect(allOut.completedOverIncomplete).toBe(true);
  });

  it('swaps strike and changes bowler after a completed 6-ball over', () => {
    // Ball 6 is a dot: ends over -> striker and non-striker swap, bowler changes.
    const dotEnd = applyDelivery({
      state: makeState({ legalBalls: 5, strikerId: 'p1', nonStrikerId: 'p2', currentBowlerId: 'b1' }),
      outcome: {
        kind: 'dot',
        runsOffBat: 0,
        extraRuns: 0,
        totalRuns: 0,
        runningRunsForStrike: 0,
        extraType: 'none',
        isLegal: true,
        isWicket: false,
        wicketType: null
      },
      battingOrderIds: battingOrder,
      dismissedIds: new Set(),
      bowlerPoolIds: bowlers,
      hadDeliveryInCurrentOver: true,
      battingTeamName: 'Deccan Volt',
      bowlingTeamName: 'Coastal Titans'
    });
    expect(dotEnd.completedOver).toBe(true);
    expect(dotEnd.completedOverIncomplete).toBe(false);
    expect(dotEnd.nextStrikerId).toBe('p2');
    expect(dotEnd.nextNonStrikerId).toBe('p1');
    expect(dotEnd.nextBowlerId).toBe('b2');
    expect(selectNextBowler(bowlers, 'b3')).toBe('b1');

    // Ball 6 is a single: double swap (odd run + end of over) keeps p1 on strike for next over.
    const singleEnd = applyDelivery({
      state: makeState({ legalBalls: 5, strikerId: 'p1', nonStrikerId: 'p2', currentBowlerId: 'b1' }),
      outcome: {
        kind: 'single',
        runsOffBat: 1,
        extraRuns: 0,
        totalRuns: 1,
        runningRunsForStrike: 1,
        extraType: 'none',
        isLegal: true,
        isWicket: false,
        wicketType: null
      },
      battingOrderIds: battingOrder,
      dismissedIds: new Set(),
      bowlerPoolIds: bowlers,
      hadDeliveryInCurrentOver: true,
      battingTeamName: 'Deccan Volt',
      bowlingTeamName: 'Coastal Titans'
    });
    expect(singleEnd.nextStrikerId).toBe('p1');
    expect(singleEnd.nextNonStrikerId).toBe('p2');
  });

  it('ends second innings immediately on chase win and computes tie/loss accurately', () => {
    const chaseWin = applyDelivery({
      state: makeState({ totalRuns: 48, targetRuns: 50, wickets: 2, legalBalls: 10 }),
      outcome: {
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
      battingOrderIds: battingOrder,
      dismissedIds: new Set(['p1', 'p2']),
      bowlerPoolIds: bowlers,
      hadDeliveryInCurrentOver: true,
      battingTeamName: 'Coastal Titans',
      bowlingTeamName: 'Deccan Volt'
    });
    expect(chaseWin.inningsCompleted).toBe(true);
    expect(chaseWin.targetAchieved).toBe(true);
    expect(chaseWin.matchResult?.winnerTeamSlot).toBe('batting');
    expect(chaseWin.matchResult?.marginText).toBe('Coastal Titans won by 8 wickets');

    const tie = applyDelivery({
      state: makeState({ totalRuns: 49, targetRuns: 50, legalBalls: 29 }),
      outcome: {
        kind: 'dot',
        runsOffBat: 0,
        extraRuns: 0,
        totalRuns: 0,
        runningRunsForStrike: 0,
        extraType: 'none',
        isLegal: true,
        isWicket: false,
        wicketType: null
      },
      battingOrderIds: battingOrder,
      dismissedIds: new Set(),
      bowlerPoolIds: bowlers,
      hadDeliveryInCurrentOver: true,
      battingTeamName: 'Coastal Titans',
      bowlingTeamName: 'Deccan Volt'
    });
    expect(tie.inningsCompleted).toBe(true);
    expect(tie.matchResult?.winnerTeamSlot).toBe('tie');
    expect(tie.matchResult?.marginText).toBe('Match tied');

    const bowlWin = applyDelivery({
      state: makeState({ totalRuns: 40, targetRuns: 50, legalBalls: 29 }),
      outcome: {
        kind: 'single',
        runsOffBat: 1,
        extraRuns: 0,
        totalRuns: 1,
        runningRunsForStrike: 1,
        extraType: 'none',
        isLegal: true,
        isWicket: false,
        wicketType: null
      },
      battingOrderIds: battingOrder,
      dismissedIds: new Set(),
      bowlerPoolIds: bowlers,
      hadDeliveryInCurrentOver: true,
      battingTeamName: 'Coastal Titans',
      bowlingTeamName: 'Deccan Volt'
    });
    expect(bowlWin.inningsCompleted).toBe(true);
    expect(bowlWin.matchResult?.winnerTeamSlot).toBe('bowling');
    expect(bowlWin.matchResult?.marginText).toBe('Deccan Volt won by 8 runs');
  });

  it('never generates wickets on no-balls in deterministic generator sweep', () => {
    for (let i = 0; i < 100; i++) {
      const r = i / 100;
      const outcome = generateDeliveryOutcome(() => r);
      if (!outcome.isLegal) {
        expect(outcome.isWicket).toBe(false);
        expect(outcome.extraRuns).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it('aggregates batter balls faced (excludes wides, includes no-balls) and bowler stats', () => {
    const players: PlayerInfo[] = [
      { id: 'p1', name: 'Batter One', role: 'batter', battingOrder: 1, isCaptain: false, isWicketkeeper: false },
      { id: 'p2', name: 'Batter Two', role: 'batter', battingOrder: 2, isCaptain: false, isWicketkeeper: false },
      { id: 'b1', name: 'Bowler One', role: 'bowler', battingOrder: 11, isCaptain: false, isWicketkeeper: false }
    ];
    const balls: BallStatInput[] = [
      { batterId: 'p1', bowlerId: 'b1', runsOffBat: 4, extraRuns: 0, totalRuns: 4, extraType: 'none', isLegal: true, isWicket: false, wicketType: null, dismissedPlayerId: null },
      { batterId: 'p1', bowlerId: 'b1', runsOffBat: 0, extraRuns: 1, totalRuns: 1, extraType: 'wide', isLegal: false, isWicket: false, wicketType: null, dismissedPlayerId: null },
      { batterId: 'p1', bowlerId: 'b1', runsOffBat: 2, extraRuns: 1, totalRuns: 3, extraType: 'no_ball', isLegal: false, isWicket: false, wicketType: null, dismissedPlayerId: null },
      { batterId: 'p1', bowlerId: 'b1', runsOffBat: 0, extraRuns: 0, totalRuns: 0, extraType: 'none', isLegal: true, isWicket: true, wicketType: 'bowled', dismissedPlayerId: 'p1' }
    ];

    const batting = computeBattingStats(balls, players, 'p2', null);
    const p1 = batting.find((b) => b.playerId === 'p1')!;
    expect(p1.runs).toBe(6);
    expect(p1.ballsFaced).toBe(3); // 4 + no-ball + wicket (wide excluded)
    expect(p1.fours).toBe(1);
    expect(p1.isOut).toBe(true);
    expect(p1.strikeRate).toBe(200);

    const bowling = computeBowlingStats(balls, players, 'b1');
    const b1 = bowling.find((b) => b.playerId === 'b1')!;
    expect(b1.legalBalls).toBe(2);
    expect(b1.overs).toBe('0.2');
    expect(b1.runsConceded).toBe(8);
    expect(b1.wickets).toBe(1);
    expect(b1.wides).toBe(1);
    expect(b1.noBalls).toBe(1);
    expect(b1.economyRate).toBe(24);
  });
});
