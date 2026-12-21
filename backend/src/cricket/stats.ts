import type { ExtraType, WicketType } from '@prisma/client';
import {
  LEGAL_BALLS_PER_OVER,
  calculateEconomyRate,
  calculateStrikeRate,
  formatOvers
} from './rules';

export interface BallStatInput {
  batterId: string;
  bowlerId: string;
  runsOffBat: number;
  extraRuns: number;
  totalRuns: number;
  extraType: ExtraType;
  isLegal: boolean;
  isWicket: boolean;
  wicketType: WicketType | null;
  dismissedPlayerId: string | null;
}

export interface PlayerInfo {
  id: string;
  name: string;
  role: string;
  battingOrder: number;
  isCaptain: boolean;
  isWicketkeeper: boolean;
}

export interface BatterStats {
  playerId: string;
  name: string;
  battingOrder: number;
  runs: number;
  ballsFaced: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  isOut: boolean;
  dismissalText: string | null;
  isOnStrike: boolean;
  isAtCrease: boolean;
}

export interface BowlerStats {
  playerId: string;
  name: string;
  legalBalls: number;
  overs: string;
  runsConceded: number;
  wickets: number;
  wides: number;
  noBalls: number;
  economyRate: number;
  isCurrentBowler: boolean;
}

/**
 * Computes batting statistics strictly from committed Ball rows (single source of truth).
 * Rule: ballsFaced increments for all deliveries except wides (no-balls DO count as balls faced).
 */
export function computeBattingStats(
  balls: readonly BallStatInput[],
  players: readonly PlayerInfo[],
  strikerId: string | null,
  nonStrikerId: string | null
): BatterStats[] {
  const byId = new Map(players.map((p) => [p.id, p]));
  const stats = new Map<
    string,
    { runs: number; ballsFaced: number; fours: number; sixes: number; isOut: boolean; dismissalText: string | null }
  >();

  const ensure = (playerId: string) => {
    let entry = stats.get(playerId);
    if (!entry) {
      entry = { runs: 0, ballsFaced: 0, fours: 0, sixes: 0, isOut: false, dismissalText: null };
      stats.set(playerId, entry);
    }
    return entry;
  };

  if (strikerId && byId.has(strikerId)) ensure(strikerId);
  if (nonStrikerId && byId.has(nonStrikerId)) ensure(nonStrikerId);

  for (const ball of balls) {
    const entry = ensure(ball.batterId);
    entry.runs += ball.runsOffBat;
    if (ball.extraType !== 'wide') {
      entry.ballsFaced += 1;
    }
    if (ball.runsOffBat === 4) entry.fours += 1;
    if (ball.runsOffBat === 6) entry.sixes += 1;

    if (ball.isWicket && ball.dismissedPlayerId) {
      const dismissed = ensure(ball.dismissedPlayerId);
      dismissed.isOut = true;
      const bowlerName = byId.get(ball.bowlerId)?.name;
      dismissed.dismissalText = `${(ball.wicketType ?? 'out').replace('_', ' ')}${bowlerName ? ` b ${bowlerName}` : ''}`;
    }
  }

  return Array.from(stats.entries())
    .map(([playerId, s]) => {
      const p = byId.get(playerId);
      return {
        playerId,
        name: p?.name ?? 'Unknown Batter',
        battingOrder: p?.battingOrder ?? 99,
        runs: s.runs,
        ballsFaced: s.ballsFaced,
        fours: s.fours,
        sixes: s.sixes,
        strikeRate: calculateStrikeRate(s.runs, s.ballsFaced),
        isOut: s.isOut,
        dismissalText: s.dismissalText,
        isOnStrike: playerId === strikerId,
        isAtCrease: (playerId === strikerId || playerId === nonStrikerId) && !s.isOut
      };
    })
    .sort((a, b) => a.battingOrder - b.battingOrder);
}

/**
 * Computes bowling statistics strictly from committed Ball rows (single source of truth).
 * Bowler runsConceded include runsOffBat + wide extras + no-ball extras.
 */
export function computeBowlingStats(
  balls: readonly BallStatInput[],
  players: readonly PlayerInfo[],
  currentBowlerId: string | null
): BowlerStats[] {
  const byId = new Map(players.map((p) => [p.id, p]));
  const stats = new Map<
    string,
    { legalBalls: number; runsConceded: number; wickets: number; wides: number; noBalls: number }
  >();

  const ensure = (playerId: string) => {
    let entry = stats.get(playerId);
    if (!entry) {
      entry = { legalBalls: 0, runsConceded: 0, wickets: 0, wides: 0, noBalls: 0 };
      stats.set(playerId, entry);
    }
    return entry;
  };

  if (currentBowlerId && byId.has(currentBowlerId)) ensure(currentBowlerId);

  for (const ball of balls) {
    const entry = ensure(ball.bowlerId);
    if (ball.isLegal) entry.legalBalls += 1;
    entry.runsConceded += ball.totalRuns;
    if (ball.isWicket) entry.wickets += 1;
    if (ball.extraType === 'wide') entry.wides += ball.extraRuns;
    if (ball.extraType === 'no_ball') entry.noBalls += 1;
  }

  return Array.from(stats.entries()).map(([playerId, s]) => {
    const p = byId.get(playerId);
    return {
      playerId,
      name: p?.name ?? 'Unknown Bowler',
      legalBalls: s.legalBalls,
      overs: formatOvers(s.legalBalls),
      runsConceded: s.runsConceded,
      wickets: s.wickets,
      wides: s.wides,
      noBalls: s.noBalls,
      economyRate: calculateEconomyRate(s.runsConceded, s.legalBalls),
      isCurrentBowler: playerId === currentBowlerId
    };
  });
}

export function getRemainingLegalBalls(oversPerInnings: number, legalBalls: number): number {
  return Math.max(0, oversPerInnings * LEGAL_BALLS_PER_OVER - legalBalls);
}
