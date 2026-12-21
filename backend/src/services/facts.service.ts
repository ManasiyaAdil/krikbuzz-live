import type { PrismaClient } from '@prisma/client';
import {
  calculateRequiredRunRate,
  calculateRunRate,
  formatOvers
} from '../cricket/rules';
import { computeBattingStats, computeBowlingStats } from '../cricket/stats';
import { Errors } from '../utils/errors';

export interface VerifiedBatterStat {
  playerId: string;
  name: string;
  runs: number;
  ballsFaced: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  isOut: boolean;
  dismissalText: string | null;
}

export interface VerifiedBowlerStat {
  playerId: string;
  name: string;
  legalBalls: number;
  overs: string;
  runsConceded: number;
  wickets: number;
  wides: number;
  noBalls: number;
  economyRate: number;
}

export interface VerifiedOverSummary {
  overNumber: number;
  runs: number;
  wickets: number;
  legalBalls: number;
  extras: number;
  fours: number;
  sixes: number;
}

export interface VerifiedInningsFacts {
  inningsId: string;
  inningsNumber: number;
  status: string;
  battingTeamName: string;
  bowlingTeamName: string;
  totalRuns: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  extras: number;
  wides: number;
  noBalls: number;
  fours: number;
  sixes: number;
  runRate: number;
  targetRuns: number | null;
  requiredRunRate: number | null;
  remainingLegalBalls: number;
  runsNeededToWin: number | null;
  batting: VerifiedBatterStat[];
  bowling: VerifiedBowlerStat[];
  topScorers: VerifiedBatterStat[];
  topWicketTakers: VerifiedBowlerStat[];
  currentPartnership: { runs: number; balls: number } | null;
  oversBreakdown: VerifiedOverSummary[];
  highestOver: VerifiedOverSummary | null;
  previousOver: VerifiedOverSummary | null;
  storedSummaryHighlights: string[] | null;
  storedSummarySource: 'ai' | 'fallback' | null;
}

export interface VerifiedMatchFactsSnapshot {
  matchId: string;
  title: string;
  isSimulated: boolean;
  cycleId: string;
  cycleNumber: number;
  cycleStatus: string;
  oversPerInnings: number;
  maxLegalBalls: number;
  currentSeq: number;
  resultText: string | null;
  lastCompletedCycle: {
    cycleNumber: number;
    resultText: string | null;
  } | null;
  innings: VerifiedInningsFacts[];
  currentInnings: VerifiedInningsFacts | null;
}

/**
 * Authoritative Grounded Match Facts Service.
 * Computes every statistic strictly from a cycle-isolated PostgreSQL snapshot.
 * Never lets an LLM run SQL or invent numbers.
 */
export class MatchFactsService {
  constructor(private readonly prisma: PrismaClient) {}

  async getMatchFactsSnapshot(
    matchId: string,
    cycleScope: 'current' | 'previous' = 'current'
  ): Promise<VerifiedMatchFactsSnapshot> {
    const match = await this.prisma.match.findUnique({
      where: { id: matchId },
      include: {
        teamA: { include: { players: { orderBy: { battingOrder: 'asc' } } } },
        teamB: { include: { players: { orderBy: { battingOrder: 'asc' } } } }
      }
    });
    if (!match) {
      throw Errors.notFound(`Match "${matchId}" not found`);
    }

    const lastCompletedCycle = await this.prisma.matchCycle.findFirst({
      where: { matchId, status: 'completed' },
      orderBy: { cycleNumber: 'desc' },
      select: { id: true, cycleNumber: true, resultText: true }
    });

    const targetCycleId =
      cycleScope === 'previous' && lastCompletedCycle
        ? lastCompletedCycle.id
        : match.activeCycleId;

    if (!targetCycleId) {
      throw Errors.notFound(`No active match cycle found for "${matchId}"`);
    }

    const cycle = await this.prisma.matchCycle.findUniqueOrThrow({
      where: { id: targetCycleId },
      include: {
        innings: {
          orderBy: { inningsNumber: 'asc' },
          include: {
            battingTeam: true,
            bowlingTeam: true,
            summary: true,
            balls: { orderBy: { seq: 'asc' } }
          }
        }
      }
    });

    const maxLegalBalls = match.oversPerInnings * 6;
    const allPlayers = [...match.teamA.players, ...match.teamB.players].map((p) => ({
      id: p.id,
      name: p.name,
      role: p.role,
      battingOrder: p.battingOrder,
      isCaptain: p.isCaptain,
      isWicketkeeper: p.isWicketkeeper
    }));

    const inningsFacts: VerifiedInningsFacts[] = cycle.innings.map((inn) => {
      const ballRecords = inn.balls.map((b) => ({
        batterId: b.batterId,
        bowlerId: b.bowlerId,
        runsOffBat: b.runsOffBat,
        extraRuns: b.extraRuns,
        totalRuns: b.totalRuns,
        extraType: b.extraType,
        isLegal: b.isLegal,
        isWicket: b.isWicket,
        wicketType: b.wicketType,
        dismissedPlayerId: b.dismissedPlayerId
      }));

      const batRows = computeBattingStats(ballRecords, allPlayers, inn.strikerId, inn.nonStrikerId);
      const bowlRows = computeBowlingStats(ballRecords, allPlayers, inn.currentBowlerId);

      const fours = inn.balls.filter((b) => b.runsOffBat === 4).length;
      const sixes = inn.balls.filter((b) => b.runsOffBat === 6).length;

      const maxRuns = batRows.length ? Math.max(...batRows.map((b) => b.runs)) : 0;
      const topScorers = maxRuns > 0 ? batRows.filter((b) => b.runs === maxRuns) : [];

      const maxWickets = bowlRows.length ? Math.max(...bowlRows.map((b) => b.wickets)) : 0;
      const topWicketTakers =
        maxWickets > 0 ? bowlRows.filter((b) => b.wickets === maxWickets) : [];

      // Partnership since last wicket
      let pRuns = 0;
      let pBalls = 0;
      for (let i = inn.balls.length - 1; i >= 0; i--) {
        const b = inn.balls[i]!;
        if (b.isWicket) break;
        pRuns += b.totalRuns;
        if (b.extraType !== 'wide') pBalls += 1;
      }

      // Per-over breakdown
      const overMap = new Map<number, VerifiedOverSummary>();
      for (const b of inn.balls) {
        let ov = overMap.get(b.overNumber);
        if (!ov) {
          ov = { overNumber: b.overNumber, runs: 0, wickets: 0, legalBalls: 0, extras: 0, fours: 0, sixes: 0 };
          overMap.set(b.overNumber, ov);
        }
        ov.runs += b.totalRuns;
        if (b.isWicket) ov.wickets += 1;
        if (b.isLegal) ov.legalBalls += 1;
        ov.extras += b.extraRuns;
        if (b.runsOffBat === 4) ov.fours += 1;
        if (b.runsOffBat === 6) ov.sixes += 1;
      }
      const oversBreakdown = Array.from(overMap.values()).sort((a, b) => a.overNumber - b.overNumber);
      const highestOver =
        oversBreakdown.length > 0
          ? oversBreakdown.reduce((best, cur) => (cur.runs > best.runs ? cur : best))
          : null;
      const completedOvers = oversBreakdown.filter((o) => o.legalBalls === 6);
      const previousOver =
        completedOvers.length > 0
          ? completedOvers[completedOvers.length - 1]!
          : oversBreakdown.length > 1
            ? oversBreakdown[oversBreakdown.length - 2]!
            : null;

      const remainingLegalBalls = Math.max(0, maxLegalBalls - inn.legalBalls);
      const targetRuns = inn.inningsNumber === 2 ? cycle.targetRuns : null;
      const runsNeededToWin =
        targetRuns !== null ? Math.max(0, targetRuns - inn.totalRuns) : null;
      const requiredRunRate =
        targetRuns !== null && inn.status === 'in_progress'
          ? calculateRequiredRunRate(targetRuns, inn.totalRuns, remainingLegalBalls)
          : null;

      const highlightsRaw = inn.summary?.highlights;
      const storedSummaryHighlights =
        Array.isArray(highlightsRaw) && highlightsRaw.every((h) => typeof h === 'string')
          ? (highlightsRaw as string[])
          : null;

      return {
        inningsId: inn.id,
        inningsNumber: inn.inningsNumber,
        status: inn.status,
        battingTeamName: inn.battingTeam.name,
        bowlingTeamName: inn.bowlingTeam.name,
        totalRuns: inn.totalRuns,
        wickets: inn.wickets,
        legalBalls: inn.legalBalls,
        overs: formatOvers(inn.legalBalls),
        extras: inn.extras,
        wides: inn.wides,
        noBalls: inn.noBalls,
        fours,
        sixes,
        runRate: calculateRunRate(inn.totalRuns, inn.legalBalls),
        targetRuns,
        requiredRunRate,
        remainingLegalBalls,
        runsNeededToWin,
        batting: batRows,
        bowling: bowlRows,
        topScorers,
        topWicketTakers,
        currentPartnership: inn.balls.length > 0 ? { runs: pRuns, balls: pBalls } : null,
        oversBreakdown,
        highestOver,
        previousOver,
        storedSummaryHighlights,
        storedSummarySource: inn.summary?.source ?? null
      };
    });

    const currentInnings =
      inningsFacts.find((i) => i.status === 'in_progress') ??
      inningsFacts[inningsFacts.length - 1] ??
      null;

    return {
      matchId: match.id,
      title: match.title,
      isSimulated: match.isSimulated,
      cycleId: cycle.id,
      cycleNumber: cycle.cycleNumber,
      cycleStatus: cycle.status,
      oversPerInnings: match.oversPerInnings,
      maxLegalBalls,
      currentSeq: match.currentSeq,
      resultText: cycle.resultText,
      lastCompletedCycle: lastCompletedCycle
        ? { cycleNumber: lastCompletedCycle.cycleNumber, resultText: lastCompletedCycle.resultText }
        : null,
      innings: inningsFacts,
      currentInnings
    };
  }
}
