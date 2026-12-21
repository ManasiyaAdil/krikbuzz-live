import type { ExtraType, WicketType } from '@prisma/client';

export type DeliveryKind =
  | 'dot'
  | 'single'
  | 'double'
  | 'triple'
  | 'four'
  | 'six'
  | 'wicket'
  | 'wide'
  | 'no_ball';

export interface SimulatedDeliveryOutcome {
  kind: DeliveryKind;
  runsOffBat: number;
  extraRuns: number;
  totalRuns: number;
  /** Completed running runs that cause odd-run strike rotation. */
  runningRunsForStrike: number;
  extraType: ExtraType;
  isLegal: boolean;
  isWicket: boolean;
  wicketType: WicketType | null;
}

export interface ScoringSnapshot {
  totalRuns: number;
  wickets: number;
  legalBalls: number;
  extras: number;
  wides: number;
  noBalls: number;
  oversPerInnings: number;
  targetRuns: number | null;
  strikerId: string;
  nonStrikerId: string;
  currentBowlerId: string;
}

export interface TransitionResult {
  nextTotalRuns: number;
  nextWickets: number;
  nextLegalBalls: number;
  nextExtras: number;
  nextWides: number;
  nextNoBalls: number;
  overNumber: number;
  ballInOver: number;
  isFirstBallOfOver: boolean;
  completedOver: boolean;
  completedOverIncomplete: boolean;
  inningsCompleted: boolean;
  targetAchieved: boolean;
  dismissedPlayerId: string | null;
  nextStrikerId: string;
  nextNonStrikerId: string;
  nextBowlerId: string;
  matchResult: {
    winnerTeamSlot: 'batting' | 'bowling' | 'tie';
    marginText: string;
  } | null;
}

export type RandomSource = () => number;

export const MAX_WICKETS = 10;
export const LEGAL_BALLS_PER_OVER = 6;

export const ALLOWED_WICKET_TYPES: readonly WicketType[] = [
  'bowled',
  'caught',
  'lbw',
  'stumped',
  'hit_wicket'
];

/**
 * Formats legal ball count into standard cricket overs notation (e.g. 17 -> "2.5").
 * Never uses decimal fractions.
 */
export function formatOvers(legalBalls: number): string {
  const safeBalls = Math.max(0, Math.floor(legalBalls));
  const completedOvers = Math.floor(safeBalls / LEGAL_BALLS_PER_OVER);
  const remainingBalls = safeBalls % LEGAL_BALLS_PER_OVER;
  return `${completedOvers}.${remainingBalls}`;
}

export function getOverParts(legalBalls: number): {
  completedOvers: number;
  remainingBalls: number;
  display: string;
} {
  const safeBalls = Math.max(0, Math.floor(legalBalls));
  const completedOvers = Math.floor(safeBalls / LEGAL_BALLS_PER_OVER);
  const remainingBalls = safeBalls % LEGAL_BALLS_PER_OVER;
  return {
    completedOvers,
    remainingBalls,
    display: `${completedOvers}.${remainingBalls}`
  };
}

/**
 * Current Run Rate = totalRuns * 6 / legalBalls, safely returning 0 when legalBalls === 0.
 */
export function calculateRunRate(totalRuns: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return Number(((totalRuns * LEGAL_BALLS_PER_OVER) / legalBalls).toFixed(2));
}

/**
 * Required Run Rate during a chase. Returns null when not chasing or no balls remain.
 */
export function calculateRequiredRunRate(
  targetRuns: number | null,
  currentRuns: number,
  remainingLegalBalls: number
): number | null {
  if (targetRuns === null) return null;
  const runsNeeded = targetRuns - currentRuns;
  if (runsNeeded <= 0) return 0;
  if (remainingLegalBalls <= 0) return null;
  return Number(((runsNeeded * LEGAL_BALLS_PER_OVER) / remainingLegalBalls).toFixed(2));
}

/**
 * Strike rate = (runs / ballsFaced) * 100, safely returning 0 when ballsFaced === 0.
 */
export function calculateStrikeRate(runs: number, ballsFaced: number): number {
  if (ballsFaced <= 0) return 0;
  return Number(((runs / ballsFaced) * 100).toFixed(2));
}

/**
 * Economy rate = (runsConceded * 6) / legalBalls, safely returning 0 when legalBalls === 0.
 */
export function calculateEconomyRate(runsConceded: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return Number(((runsConceded * LEGAL_BALLS_PER_OVER) / legalBalls).toFixed(2));
}

/**
 * Computes the 1-based prediction/over number for the NEXT delivery to be bowled.
 * e.g. legalBalls 0..5 -> over 1; 6..11 -> over 2.
 */
export function getCurrentOverNumber(preDeliveryLegalBalls: number): number {
  return Math.floor(Math.max(0, preDeliveryLegalBalls) / LEGAL_BALLS_PER_OVER) + 1;
}

/**
 * Generates a realistic weighted cricket delivery outcome using an injectable RandomSource
 * so unit tests are 100% deterministic and reproducible.
 */
export function generateDeliveryOutcome(rand: RandomSource = Math.random): SimulatedDeliveryOutcome {
  const roll = rand();

  // Weighted T20/5-over showcase distribution:
  // dot 28%, 1 run 30%, 2 runs 10%, 3 runs 2%, 4 runs 12%, 6 runs 5%, wicket 5%, wide 5%, no-ball 3%
  if (roll < 0.28) {
    return {
      kind: 'dot',
      runsOffBat: 0,
      extraRuns: 0,
      totalRuns: 0,
      runningRunsForStrike: 0,
      extraType: 'none',
      isLegal: true,
      isWicket: false,
      wicketType: null
    };
  }
  if (roll < 0.58) {
    return {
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
  }
  if (roll < 0.68) {
    return {
      kind: 'double',
      runsOffBat: 2,
      extraRuns: 0,
      totalRuns: 2,
      runningRunsForStrike: 2,
      extraType: 'none',
      isLegal: true,
      isWicket: false,
      wicketType: null
    };
  }
  if (roll < 0.70) {
    return {
      kind: 'triple',
      runsOffBat: 3,
      extraRuns: 0,
      totalRuns: 3,
      runningRunsForStrike: 3,
      extraType: 'none',
      isLegal: true,
      isWicket: false,
      wicketType: null
    };
  }
  if (roll < 0.82) {
    return {
      kind: 'four',
      runsOffBat: 4,
      extraRuns: 0,
      totalRuns: 4,
      runningRunsForStrike: 0,
      extraType: 'none',
      isLegal: true,
      isWicket: false,
      wicketType: null
    };
  }
  if (roll < 0.87) {
    return {
      kind: 'six',
      runsOffBat: 6,
      extraRuns: 0,
      totalRuns: 6,
      runningRunsForStrike: 0,
      extraType: 'none',
      isLegal: true,
      isWicket: false,
      wicketType: null
    };
  }
  if (roll < 0.92) {
    const wicketIdx = Math.min(
      ALLOWED_WICKET_TYPES.length - 1,
      Math.floor(rand() * ALLOWED_WICKET_TYPES.length)
    );
    return {
      kind: 'wicket',
      runsOffBat: 0,
      extraRuns: 0,
      totalRuns: 0,
      runningRunsForStrike: 0,
      extraType: 'none',
      isLegal: true,
      isWicket: true,
      wicketType: ALLOWED_WICKET_TYPES[wicketIdx] ?? 'bowled'
    };
  }
  if (roll < 0.97) {
    // Wide: at least 1 extra run; 15% chance of an extra run stolen (total 2, odd running run swaps strike)
    const ranExtra = rand() < 0.15 ? 1 : 0;
    return {
      kind: 'wide',
      runsOffBat: 0,
      extraRuns: 1 + ranExtra,
      totalRuns: 1 + ranExtra,
      runningRunsForStrike: ranExtra,
      extraType: 'wide',
      isLegal: false,
      isWicket: false,
      wicketType: null
    };
  }

  // No-ball: 1 penalty extra + runs off bat (0, 1, 2, or 4). Wickets are intentionally excluded on no-balls.
  const nbRoll = rand();
  const runsOffBat = nbRoll < 0.35 ? 0 : nbRoll < 0.65 ? 1 : nbRoll < 0.82 ? 2 : 4;
  return {
    kind: 'no_ball',
    runsOffBat,
    extraRuns: 1,
    totalRuns: 1 + runsOffBat,
    runningRunsForStrike: runsOffBat === 4 ? 0 : runsOffBat,
    extraType: 'no_ball',
    isLegal: false,
    isWicket: false,
    wicketType: null
  };
}

/**
 * Picks the next bowler from the bowling rotation list, never repeating the previous bowler
 * if at least two bowlers are available.
 */
export function selectNextBowler(bowlerPoolIds: readonly string[], currentBowlerId: string): string {
  if (bowlerPoolIds.length === 0) return currentBowlerId;
  if (bowlerPoolIds.length === 1) return bowlerPoolIds[0]!;
  const currentIdx = bowlerPoolIds.indexOf(currentBowlerId);
  const nextIdx = currentIdx === -1 ? 0 : (currentIdx + 1) % bowlerPoolIds.length;
  const candidate = bowlerPoolIds[nextIdx]!;
  if (candidate === currentBowlerId) {
    return bowlerPoolIds[(nextIdx + 1) % bowlerPoolIds.length]!;
  }
  return candidate;
}

/**
 * Deterministic factual description for a delivery (NOT AI-generated).
 */
export function buildDeterministicDescription(params: {
  batterName: string;
  bowlerName: string;
  outcome: SimulatedDeliveryOutcome;
  overDisplay: string;
}): string {
  const { batterName, bowlerName, outcome, overDisplay } = params;
  const prefix = `${overDisplay} ${bowlerName} to ${batterName}:`;

  switch (outcome.kind) {
    case 'dot':
      return `${prefix} no run, dot ball.`;
    case 'single':
      return `${prefix} 1 run taken.`;
    case 'double':
      return `${prefix} 2 runs completed.`;
    case 'triple':
      return `${prefix} 3 runs completed.`;
    case 'four':
      return `${prefix} FOUR! Boundary off the bat.`;
    case 'six':
      return `${prefix} SIX! Cleared the boundary.`;
    case 'wicket':
      return `${prefix} WICKET (${(outcome.wicketType ?? 'bowled').replace('_', ' ')})! ${batterName} is out.`;
    case 'wide':
      return outcome.extraRuns > 1
        ? `${prefix} wide ball plus ${outcome.extraRuns - 1} run (${outcome.totalRuns} extras).`
        : `${prefix} wide ball (1 extra).`;
    case 'no_ball':
      return outcome.runsOffBat > 0
        ? `${prefix} NO-BALL plus ${outcome.runsOffBat} off the bat (${outcome.totalRuns} runs).`
        : `${prefix} NO-BALL (1 penalty extra).`;
  }
}

/**
 * Pure state-transition function applying one delivery to an innings snapshot.
 * Guarantees internally consistent cricket scoring invariants.
 */
export function applyDelivery(params: {
  state: ScoringSnapshot;
  outcome: SimulatedDeliveryOutcome;
  battingOrderIds: readonly string[];
  dismissedIds: ReadonlySet<string>;
  bowlerPoolIds: readonly string[];
  hadDeliveryInCurrentOver: boolean;
  battingTeamName: string;
  bowlingTeamName: string;
}): TransitionResult {
  const {
    state,
    outcome,
    battingOrderIds,
    dismissedIds,
    bowlerPoolIds,
    hadDeliveryInCurrentOver,
    battingTeamName,
    bowlingTeamName
  } = params;

  // Enforce invariant: no wickets allowed on no-balls or wides.
  if (outcome.isWicket && !outcome.isLegal) {
    throw new Error('Invalid outcome: wicket cannot occur on an illegal delivery in this ruleset');
  }
  if (outcome.extraType === 'wide' && outcome.extraRuns < 1) {
    throw new Error('Invalid outcome: wide must add at least 1 extra run');
  }
  if (outcome.extraType === 'no_ball' && outcome.extraRuns < 1) {
    throw new Error('Invalid outcome: no-ball must add at least 1 penalty extra');
  }

  const maxLegalBalls = state.oversPerInnings * LEGAL_BALLS_PER_OVER;
  const overNumber = getCurrentOverNumber(state.legalBalls);
  const ballInOver = outcome.isLegal
    ? (state.legalBalls % LEGAL_BALLS_PER_OVER) + 1
    : 0;
  const isFirstBallOfOver = !hadDeliveryInCurrentOver;

  const nextTotalRuns = state.totalRuns + outcome.totalRuns;
  const nextExtras = state.extras + outcome.extraRuns;
  const nextWides = state.wides + (outcome.extraType === 'wide' ? outcome.extraRuns : 0);
  const nextNoBalls = state.noBalls + (outcome.extraType === 'no_ball' ? 1 : 0);
  const nextLegalBalls = state.legalBalls + (outcome.isLegal ? 1 : 0);
  const nextWickets = state.wickets + (outcome.isWicket ? 1 : 0);

  let nextStrikerId = state.strikerId;
  let nextNonStrikerId = state.nonStrikerId;
  let dismissedPlayerId: string | null = null;

  if (outcome.isWicket) {
    dismissedPlayerId = state.strikerId;
    const unavailable = new Set<string>(dismissedIds);
    unavailable.add(state.strikerId);
    unavailable.add(state.nonStrikerId);
    const nextBatter = battingOrderIds.find((id) => !unavailable.has(id));
    if (nextBatter) {
      nextStrikerId = nextBatter;
    }
  } else if (outcome.runningRunsForStrike % 2 === 1) {
    const temp = nextStrikerId;
    nextStrikerId = nextNonStrikerId;
    nextNonStrikerId = temp;
  }

  const targetAchieved = state.targetRuns !== null && nextTotalRuns >= state.targetRuns;
  const ballsExhausted = nextLegalBalls >= maxLegalBalls;
  const allOut = nextWickets >= MAX_WICKETS;
  const inningsCompleted = targetAchieved || ballsExhausted || allOut;

  const completedSixBallOver = outcome.isLegal && nextLegalBalls > 0 && nextLegalBalls % LEGAL_BALLS_PER_OVER === 0;
  const completedOverIncomplete = inningsCompleted && !completedSixBallOver;
  const completedOver = completedSixBallOver || completedOverIncomplete;

  let nextBowlerId = state.currentBowlerId;
  if (completedSixBallOver && !inningsCompleted) {
    const temp = nextStrikerId;
    nextStrikerId = nextNonStrikerId;
    nextNonStrikerId = temp;
    nextBowlerId = selectNextBowler(bowlerPoolIds, state.currentBowlerId);
  }

  let matchResult: TransitionResult['matchResult'] = null;
  if (state.targetRuns !== null && inningsCompleted) {
    const firstInningsScore = state.targetRuns - 1;
    if (nextTotalRuns >= state.targetRuns) {
      const wicketsRemaining = Math.max(0, MAX_WICKETS - nextWickets);
      matchResult = {
        winnerTeamSlot: 'batting',
        marginText: `${battingTeamName} won by ${wicketsRemaining} ${wicketsRemaining === 1 ? 'wicket' : 'wickets'}`
      };
    } else if (nextTotalRuns === firstInningsScore) {
      matchResult = {
        winnerTeamSlot: 'tie',
        marginText: 'Match tied'
      };
    } else {
      const runMargin = firstInningsScore - nextTotalRuns;
      matchResult = {
        winnerTeamSlot: 'bowling',
        marginText: `${bowlingTeamName} won by ${runMargin} ${runMargin === 1 ? 'run' : 'runs'}`
      };
    }
  }

  return {
    nextTotalRuns,
    nextWickets,
    nextLegalBalls,
    nextExtras,
    nextWides,
    nextNoBalls,
    overNumber,
    ballInOver,
    isFirstBallOfOver,
    completedOver,
    completedOverIncomplete,
    inningsCompleted,
    targetAchieved,
    dismissedPlayerId,
    nextStrikerId,
    nextNonStrikerId,
    nextBowlerId,
    matchResult
  };
}
