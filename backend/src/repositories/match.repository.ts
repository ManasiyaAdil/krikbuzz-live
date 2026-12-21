import {
  CommentarySource,
  InningsStatus,
  MatchStatus,
  type ExtraType,
  type PrismaClient,
  type WicketType
} from '@prisma/client';
import type { DomainMatchEvent } from '../cricket/events';
import {
  applyDelivery,
  buildDeterministicDescription,
  calculateRequiredRunRate,
  calculateRunRate,
  formatOvers,
  generateDeliveryOutcome,
  getCurrentOverNumber,
  type RandomSource,
  type SimulatedDeliveryOutcome
} from '../cricket/rules';
import {
  computeBattingStats,
  computeBowlingStats,
  getRemainingLegalBalls,
  type BatterStats,
  type BowlerStats,
  type PlayerInfo
} from '../cricket/stats';
import { Errors } from '../utils/errors';

export interface MatchSummaryDTO {
  id: string;
  title: string;
  formatLabel: string;
  isSimulated: boolean;
  status: MatchStatus;
  oversPerInnings: number;
  currentSeq: number;
  teamA: { id: string; name: string; shortName: string; primaryColor: string };
  teamB: { id: string; name: string; shortName: string; primaryColor: string };
  currentCycle: {
    id: string;
    cycleNumber: number;
    status: MatchStatus;
    targetRuns: number | null;
    resultText: string | null;
    winnerTeamId: string | null;
  } | null;
  currentInnings: {
    id: string;
    inningsNumber: number;
    status: InningsStatus;
    battingTeamId: string;
    battingTeamName: string;
    battingTeamShortName: string;
    bowlingTeamId: string;
    bowlingTeamName: string;
    bowlingTeamShortName: string;
    runs: number;
    wickets: number;
    legalBalls: number;
    overs: string;
    currentOverNumber: number;
    extras: number;
    wides: number;
    noBalls: number;
    runRate: number;
    targetRuns: number | null;
    requiredRunRate: number | null;
    remainingLegalBalls: number;
  } | null;
  lastCompletedResult: {
    cycleNumber: number;
    resultText: string | null;
    winnerTeamId: string | null;
  } | null;
  updatedAt: string;
}

export interface BallDTO {
  id: string;
  matchId: string;
  matchCycleId: string;
  cycleNumber: number;
  seq: number;
  innings: number;
  over: number;
  ballInOver: number;
  batterId: string;
  batterName: string;
  bowlerId: string;
  bowlerName: string;
  runsOffBat: number;
  extraRuns: number;
  runs: number;
  extraType: ExtraType;
  isLegal: boolean;
  isWicket: boolean;
  wicketType: WicketType | null;
  dismissedPlayerId: string | null;
  description: string | null;
  descriptionSource: 'deterministic' | 'ai' | 'fallback';
  isAiGenerated: boolean;
  createdAt: string;
}

export interface InningsScorecardDTO {
  inningsNumber: number;
  status: InningsStatus;
  battingTeam: { id: string; name: string; shortName: string; primaryColor: string };
  bowlingTeam: { id: string; name: string; shortName: string; primaryColor: string };
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  extras: number;
  wides: number;
  noBalls: number;
  runRate: number;
  batting: BatterStats[];
  bowling: BowlerStats[];
  fallOfWickets: Array<{
    wicketNumber: number;
    seq: number;
    overNumber: number;
    ballInOver: number;
    batterName: string;
    wicketType: WicketType | null;
    scoreAtDismissal: string;
  }>;
}

export interface ScorecardDTO {
  matchId: string;
  title: string;
  isSimulated: boolean;
  formatLabel: string;
  status: MatchStatus;
  currentSeq: number;
  cycleNumber: number;
  targetRuns: number | null;
  resultText: string | null;
  innings: InningsScorecardDTO[];
}

export interface SimulateCommitResult {
  ball: BallDTO;
  match: MatchSummaryDTO;
  events: DomainMatchEvent[];
}

function getBowlerPool(players: readonly PlayerInfo[]): string[] {
  // Prefer dedicated bowlers and lower-order all-rounders (battingOrder >= 6) in reverse order.
  const specialists = [...players]
    .filter((p) => p.role === 'bowler' || p.role === 'all_rounder')
    .sort((a, b) => b.battingOrder - a.battingOrder)
    .map((p) => p.id);
  if (specialists.length >= 2) return specialists;
  return [...players]
    .sort((a, b) => b.battingOrder - a.battingOrder)
    .slice(0, 5)
    .map((p) => p.id);
}

function getBattingOrder(players: readonly PlayerInfo[]): string[] {
  return [...players].sort((a, b) => a.battingOrder - b.battingOrder).map((p) => p.id);
}

export class PrismaMatchRepository {
  // Immutable fictional team/player rosters cached per matchId to reduce WAN DB round-trips per tick.
  private readonly rosterCache = new Map<
    string,
    {
      teamA: { id: string; name: string; shortName: string; primaryColor: string; players: PlayerInfo[] };
      teamB: { id: string; name: string; shortName: string; primaryColor: string; players: PlayerInfo[] };
    }
  >();

  constructor(private readonly prisma: PrismaClient) {}

  async listMatches(): Promise<MatchSummaryDTO[]> {
    const matches = await this.prisma.match.findMany({
      orderBy: [{ id: 'asc' }],
      include: {
        teamA: true,
        teamB: true,
        activeCycle: {
          include: {
            innings: {
              orderBy: { inningsNumber: 'asc' },
              include: {
                battingTeam: true,
                bowlingTeam: true
              }
            }
          }
        },
        cycles: {
          where: { status: MatchStatus.completed },
          orderBy: { cycleNumber: 'desc' },
          take: 1,
          select: {
            cycleNumber: true,
            resultText: true,
            winnerTeamId: true
          }
        }
      }
    });

    return matches.map((m) => this.mapMatchSummary(m));
  }

  async getMatchSummaryById(matchId: string): Promise<MatchSummaryDTO | null> {
    const match = await this.prisma.match.findUnique({
      where: { id: matchId },
      include: {
        teamA: true,
        teamB: true,
        activeCycle: {
          include: {
            innings: {
              orderBy: { inningsNumber: 'asc' },
              include: {
                battingTeam: true,
                bowlingTeam: true
              }
            }
          }
        },
        cycles: {
          where: { status: MatchStatus.completed },
          orderBy: { cycleNumber: 'desc' },
          take: 1,
          select: {
            cycleNumber: true,
            resultText: true,
            winnerTeamId: true
          }
        }
      }
    });
    if (!match) return null;
    return this.mapMatchSummary(match);
  }

  private mapMatchSummary(m: {
    id: string;
    title: string;
    formatLabel: string;
    isSimulated: boolean;
    status: MatchStatus;
    oversPerInnings: number;
    currentSeq: number;
    updatedAt: Date;
    teamA: { id: string; name: string; shortName: string; primaryColor: string };
    teamB: { id: string; name: string; shortName: string; primaryColor: string };
    activeCycle: {
      id: string;
      cycleNumber: number;
      status: MatchStatus;
      targetRuns: number | null;
      resultText: string | null;
      winnerTeamId: string | null;
      innings: Array<{
        id: string;
        inningsNumber: number;
        status: InningsStatus;
        battingTeamId: string;
        bowlingTeamId: string;
        totalRuns: number;
        wickets: number;
        legalBalls: number;
        extras: number;
        wides: number;
        noBalls: number;
        battingTeam: { name: string; shortName: string };
        bowlingTeam: { name: string; shortName: string };
      }>;
    } | null;
    cycles: Array<{
      cycleNumber: number;
      resultText: string | null;
      winnerTeamId: string | null;
    }>;
  }): MatchSummaryDTO {
    const cycle = m.activeCycle;
    const activeInnings =
      cycle?.innings.find((inn) => inn.status === InningsStatus.in_progress) ??
      cycle?.innings.find((inn) => inn.inningsNumber === 2 && inn.legalBalls > 0) ??
      cycle?.innings.find((inn) => inn.inningsNumber === 1) ??
      null;

    const targetRuns =
      activeInnings && activeInnings.inningsNumber === 2 ? cycle?.targetRuns ?? null : null;
    const remainingLegalBalls = activeInnings
      ? getRemainingLegalBalls(m.oversPerInnings, activeInnings.legalBalls)
      : m.oversPerInnings * 6;

    return {
      id: m.id,
      title: m.title,
      formatLabel: m.formatLabel,
      isSimulated: m.isSimulated,
      status: m.status,
      oversPerInnings: m.oversPerInnings,
      currentSeq: m.currentSeq,
      teamA: {
        id: m.teamA.id,
        name: m.teamA.name,
        shortName: m.teamA.shortName,
        primaryColor: m.teamA.primaryColor
      },
      teamB: {
        id: m.teamB.id,
        name: m.teamB.name,
        shortName: m.teamB.shortName,
        primaryColor: m.teamB.primaryColor
      },
      currentCycle: cycle
        ? {
            id: cycle.id,
            cycleNumber: cycle.cycleNumber,
            status: cycle.status,
            targetRuns: cycle.targetRuns,
            resultText: cycle.resultText,
            winnerTeamId: cycle.winnerTeamId
          }
        : null,
      currentInnings: activeInnings
        ? {
            id: activeInnings.id,
            inningsNumber: activeInnings.inningsNumber,
            status: activeInnings.status,
            battingTeamId: activeInnings.battingTeamId,
            battingTeamName: activeInnings.battingTeam.name,
            battingTeamShortName: activeInnings.battingTeam.shortName,
            bowlingTeamId: activeInnings.bowlingTeamId,
            bowlingTeamName: activeInnings.bowlingTeam.name,
            bowlingTeamShortName: activeInnings.bowlingTeam.shortName,
            runs: activeInnings.totalRuns,
            wickets: activeInnings.wickets,
            legalBalls: activeInnings.legalBalls,
            overs: formatOvers(activeInnings.legalBalls),
            currentOverNumber: getCurrentOverNumber(activeInnings.legalBalls),
            extras: activeInnings.extras,
            wides: activeInnings.wides,
            noBalls: activeInnings.noBalls,
            runRate: calculateRunRate(activeInnings.totalRuns, activeInnings.legalBalls),
            targetRuns,
            requiredRunRate: calculateRequiredRunRate(
              targetRuns,
              activeInnings.totalRuns,
              remainingLegalBalls
            ),
            remainingLegalBalls
          }
        : null,
      lastCompletedResult: m.cycles[0] ?? null,
      updatedAt: m.updatedAt.toISOString()
    };
  }

  async getMatchCursor(matchId: string): Promise<{ currentSeq: number } | null> {
    return this.prisma.match.findUnique({
      where: { id: matchId },
      select: { currentSeq: true }
    });
  }

  /**
   * Fetches committed balls strictly in ascending seq order within (afterSeq, upToSeq]
   * using bounded batches so WebSocket replay never truncates history and never spikes memory.
   */
  async getBallsRange(
    matchId: string,
    afterSeq: number,
    upToSeq: number,
    take = 200
  ): Promise<BallDTO[]> {
    const balls = await this.prisma.ball.findMany({
      where: {
        matchId,
        seq: { gt: afterSeq, lte: upToSeq }
      },
      orderBy: { seq: 'asc' },
      take,
      include: {
        matchCycle: { select: { cycleNumber: true } },
        batter: { select: { name: true } },
        bowler: { select: { name: true } }
      }
    });

    return balls.map((b) => ({
      id: b.id,
      matchId: b.matchId,
      matchCycleId: b.matchCycleId,
      cycleNumber: b.matchCycle.cycleNumber,
      seq: b.seq,
      innings: b.inningsNumber,
      over: b.overNumber,
      ballInOver: b.ballInOver,
      batterId: b.batterId,
      batterName: b.batter.name,
      bowlerId: b.bowlerId,
      bowlerName: b.bowler.name,
      runsOffBat: b.runsOffBat,
      extraRuns: b.extraRuns,
      runs: b.totalRuns,
      extraType: b.extraType,
      isLegal: b.isLegal,
      isWicket: b.isWicket,
      wicketType: b.wicketType,
      dismissedPlayerId: b.dismissedPlayerId,
      description: b.commentary,
      descriptionSource: b.commentarySource === CommentarySource.ai ? 'ai' : 'deterministic',
      isAiGenerated: b.commentarySource === CommentarySource.ai,
      createdAt: b.createdAt.toISOString()
    }));
  }

  async getBallsSince(matchId: string, since: number): Promise<BallDTO[] | null> {
    const matchExists = await this.prisma.match.findUnique({
      where: { id: matchId },
      select: { id: true }
    });
    if (!matchExists) return null;

    // IMPORTANT: Do not truncate replay history; always return ascending sequence order.
    const balls = await this.prisma.ball.findMany({
      where: {
        matchId,
        seq: { gt: since }
      },
      orderBy: { seq: 'asc' },
      include: {
        matchCycle: { select: { cycleNumber: true } },
        batter: { select: { name: true } },
        bowler: { select: { name: true } }
      }
    });

    return balls.map((b) => ({
      id: b.id,
      matchId: b.matchId,
      matchCycleId: b.matchCycleId,
      cycleNumber: b.matchCycle.cycleNumber,
      seq: b.seq,
      innings: b.inningsNumber,
      over: b.overNumber,
      ballInOver: b.ballInOver,
      batterId: b.batterId,
      batterName: b.batter.name,
      bowlerId: b.bowlerId,
      bowlerName: b.bowler.name,
      runsOffBat: b.runsOffBat,
      extraRuns: b.extraRuns,
      runs: b.totalRuns,
      extraType: b.extraType,
      isLegal: b.isLegal,
      isWicket: b.isWicket,
      wicketType: b.wicketType,
      dismissedPlayerId: b.dismissedPlayerId,
      description: b.commentary,
      descriptionSource: b.commentarySource === CommentarySource.ai ? 'ai' : 'deterministic',
      isAiGenerated: b.commentarySource === CommentarySource.ai,
      createdAt: b.createdAt.toISOString()
    }));
  }

  async getScorecard(matchId: string): Promise<ScorecardDTO | null> {
    const match = await this.prisma.match.findUnique({
      where: { id: matchId },
      include: {
        teamA: { include: { players: { orderBy: { battingOrder: 'asc' } } } },
        teamB: { include: { players: { orderBy: { battingOrder: 'asc' } } } },
        activeCycle: {
          include: {
            innings: {
              orderBy: { inningsNumber: 'asc' },
              include: {
                battingTeam: true,
                bowlingTeam: true,
                balls: {
                  orderBy: { seq: 'asc' }
                }
              }
            }
          }
        }
      }
    });

    if (!match || !match.activeCycle) return null;

    const playersByTeam = new Map<string, PlayerInfo[]>([
      [match.teamAId, match.teamA.players],
      [match.teamBId, match.teamB.players]
    ]);

    const inningsDTOs: InningsScorecardDTO[] = match.activeCycle.innings.map((inn) => {
      const battingPlayers = playersByTeam.get(inn.battingTeamId) ?? [];
      const bowlingPlayers = playersByTeam.get(inn.bowlingTeamId) ?? [];
      const allPlayers = [...battingPlayers, ...bowlingPlayers];
      const batterNameById = new Map(battingPlayers.map((p) => [p.id, p.name]));

      let runningScore = 0;
      let runningWickets = 0;
      const fallOfWickets: InningsScorecardDTO['fallOfWickets'] = [];
      for (const ball of inn.balls) {
        runningScore += ball.totalRuns;
        if (ball.isWicket) {
          runningWickets += 1;
          fallOfWickets.push({
            wicketNumber: runningWickets,
            seq: ball.seq,
            overNumber: ball.overNumber,
            ballInOver: ball.ballInOver,
            batterName: batterNameById.get(ball.dismissedPlayerId ?? ball.batterId) ?? 'Unknown',
            wicketType: ball.wicketType,
            scoreAtDismissal: `${runningScore}/${runningWickets}`
          });
        }
      }

      return {
        inningsNumber: inn.inningsNumber,
        status: inn.status,
        battingTeam: {
          id: inn.battingTeam.id,
          name: inn.battingTeam.name,
          shortName: inn.battingTeam.shortName,
          primaryColor: inn.battingTeam.primaryColor
        },
        bowlingTeam: {
          id: inn.bowlingTeam.id,
          name: inn.bowlingTeam.name,
          shortName: inn.bowlingTeam.shortName,
          primaryColor: inn.bowlingTeam.primaryColor
        },
        runs: inn.totalRuns,
        wickets: inn.wickets,
        legalBalls: inn.legalBalls,
        overs: formatOvers(inn.legalBalls),
        extras: inn.extras,
        wides: inn.wides,
        noBalls: inn.noBalls,
        runRate: calculateRunRate(inn.totalRuns, inn.legalBalls),
        batting: computeBattingStats(inn.balls, allPlayers, inn.strikerId, inn.nonStrikerId),
        bowling: computeBowlingStats(inn.balls, allPlayers, inn.currentBowlerId),
        fallOfWickets
      };
    });

    return {
      matchId: match.id,
      title: match.title,
      isSimulated: match.isSimulated,
      formatLabel: match.formatLabel,
      status: match.status,
      currentSeq: match.currentSeq,
      cycleNumber: match.activeCycle.cycleNumber,
      targetRuns: match.activeCycle.targetRuns,
      resultText: match.activeCycle.resultText,
      innings: inningsDTOs
    };
  }

  /**
   * Executes one transaction-safe simulated delivery under a PostgreSQL row lock (SELECT ... FOR UPDATE)
   * on the matches table. Prevents overlapping sequence allocation, duplicate balls, and inconsistent state
   * across both concurrent requests and multiple simulator instances.
   */
  async simulateOneDelivery(
    matchId: string,
    options?: {
      rand?: RandomSource;
      forcedOutcome?: SimulatedDeliveryOutcome;
      beforeCommitHook?: () => void | Promise<void>;
      onCommitted?: (events: DomainMatchEvent[]) => void;
    }
  ): Promise<SimulateCommitResult> {
    const commitPayload = await this.prisma.$transaction(
      async (tx) => {
        // Row-level exclusive lock serializes all writers for this match atomically.
        const lockedRows = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM matches WHERE id = ${matchId} FOR UPDATE
        `;
        if (lockedRows.length === 0) {
          throw Errors.notFound(`Match "${matchId}" not found`);
        }

        const match = await tx.match.findUniqueOrThrow({
          where: { id: matchId },
          include: {
            activeCycle: {
              include: { innings: { orderBy: { inningsNumber: 'asc' } } }
            }
          }
        });

        let cachedRoster = this.rosterCache.get(matchId);
        if (!cachedRoster) {
          const teams = await tx.match.findUniqueOrThrow({
            where: { id: matchId },
            select: {
              teamA: { include: { players: { orderBy: { battingOrder: 'asc' } } } },
              teamB: { include: { players: { orderBy: { battingOrder: 'asc' } } } }
            }
          });
          cachedRoster = { teamA: teams.teamA, teamB: teams.teamB };
          this.rosterCache.set(matchId, cachedRoster);
        }

        const teamsById = new Map([
          [cachedRoster.teamA.id, cachedRoster.teamA],
          [cachedRoster.teamB.id, cachedRoster.teamB]
        ]);

        // Ensure an active MatchCycle exists (defensive restart safety).
        let cycle = match.activeCycle;

        if (!cycle || cycle.status === MatchStatus.completed) {
          const latestCycle = await tx.matchCycle.findFirst({
            where: { matchId: match.id },
            orderBy: { cycleNumber: 'desc' },
            select: { cycleNumber: true, battingFirstTeamId: true }
          });
          const nextCycleNumber = (latestCycle?.cycleNumber ?? 0) + 1;
          const battingFirstTeamId =
            latestCycle?.battingFirstTeamId === match.teamAId ? match.teamBId : match.teamAId;
          const bowlingFirstTeamId =
            battingFirstTeamId === match.teamAId ? match.teamBId : match.teamAId;
          const batFirst = teamsById.get(battingFirstTeamId)!;
          const bowlFirst = teamsById.get(bowlingFirstTeamId)!;
          const batFirstPool = getBowlerPool(batFirst.players);
          const bowlFirstPool = getBowlerPool(bowlFirst.players);

          const createdCycle = await tx.matchCycle.create({
            data: {
              matchId: match.id,
              cycleNumber: nextCycleNumber,
              battingFirstTeamId,
              status: MatchStatus.live,
              startedAt: new Date()
            }
          });

          await tx.innings.createMany({
            data: [
              {
                matchCycleId: createdCycle.id,
                inningsNumber: 1,
                battingTeamId: batFirst.id,
                bowlingTeamId: bowlFirst.id,
                status: InningsStatus.in_progress,
                strikerId: batFirst.players[0]?.id ?? null,
                nonStrikerId: batFirst.players[1]?.id ?? null,
                currentBowlerId: bowlFirstPool[0] ?? null
              },
              {
                matchCycleId: createdCycle.id,
                inningsNumber: 2,
                battingTeamId: bowlFirst.id,
                bowlingTeamId: batFirst.id,
                status: InningsStatus.pending,
                strikerId: bowlFirst.players[0]?.id ?? null,
                nonStrikerId: bowlFirst.players[1]?.id ?? null,
                currentBowlerId: batFirstPool[0] ?? null
              }
            ]
          });

          await tx.match.update({
            where: { id: match.id },
            data: { activeCycleId: createdCycle.id, status: MatchStatus.live }
          });

          cycle = await tx.matchCycle.findUniqueOrThrow({
            where: { id: createdCycle.id },
            include: { innings: { orderBy: { inningsNumber: 'asc' } } }
          });
        }

        // Resolve current active innings inside this cycle.
        let innings =
          cycle.innings.find((inn) => inn.status === InningsStatus.in_progress) ??
          cycle.innings.find((inn) => inn.status === InningsStatus.pending);

        if (!innings) {
          throw Errors.conflict('No pending or active innings found for current match cycle');
        }

        if (innings.status === InningsStatus.pending) {
          innings = await tx.innings.update({
            where: { id: innings.id },
            data: { status: InningsStatus.in_progress }
          });
        }

        if (cycle.status !== MatchStatus.live) {
          cycle = await tx.matchCycle.update({
            where: { id: cycle.id },
            data: { status: MatchStatus.live, startedAt: cycle.startedAt ?? new Date() },
            include: { innings: { orderBy: { inningsNumber: 'asc' } } }
          });
        }

        const battingTeam = teamsById.get(innings.battingTeamId)!;
        const bowlingTeam = teamsById.get(innings.bowlingTeamId)!;
        const battingOrderIds = getBattingOrder(battingTeam.players);
        const bowlerPoolIds = getBowlerPool(bowlingTeam.players);

        const strikerId = innings.strikerId ?? battingOrderIds[0]!;
        const nonStrikerId = innings.nonStrikerId ?? battingOrderIds[1]!;
        const currentBowlerId = innings.currentBowlerId ?? bowlerPoolIds[0]!;

        const preOverNumber = getCurrentOverNumber(innings.legalBalls);
        const [dismissedRows, overBalls] = await Promise.all([
          tx.ball.findMany({
            where: { inningsId: innings.id, isWicket: true, dismissedPlayerId: { not: null } },
            select: { dismissedPlayerId: true }
          }),
          tx.ball.findMany({
            where: { inningsId: innings.id, overNumber: preOverNumber },
            select: { totalRuns: true }
          })
        ]);

        const dismissedIds = new Set(
          dismissedRows.map((d) => d.dismissedPlayerId).filter((id): id is string => Boolean(id))
        );

        const outcome = options?.forcedOutcome ?? generateDeliveryOutcome(options?.rand);

        const transition = applyDelivery({
          state: {
            totalRuns: innings.totalRuns,
            wickets: innings.wickets,
            legalBalls: innings.legalBalls,
            extras: innings.extras,
            wides: innings.wides,
            noBalls: innings.noBalls,
            oversPerInnings: match.oversPerInnings,
            targetRuns: innings.inningsNumber === 2 ? cycle.targetRuns : null,
            strikerId,
            nonStrikerId,
            currentBowlerId
          },
          outcome,
          battingOrderIds,
          dismissedIds,
          bowlerPoolIds,
          hadDeliveryInCurrentOver: overBalls.length > 0,
          battingTeamName: battingTeam.name,
          bowlingTeamName: bowlingTeam.name
        });

        // Atomic monotonic sequence increment (guaranteed serialized by FOR UPDATE lock).
        const seqRow = await tx.match.update({
          where: { id: match.id },
          data: {
            currentSeq: { increment: 1 },
            status: MatchStatus.live
          },
          select: { currentSeq: true }
        });
        const nextSeq = seqRow.currentSeq;

        const batterName = battingTeam.players.find((p) => p.id === strikerId)?.name ?? 'Batter';
        const bowlerName =
          bowlingTeam.players.find((p) => p.id === currentBowlerId)?.name ?? 'Bowler';
        const overDisplay = outcome.isLegal
          ? `${transition.overNumber - 1}.${transition.ballInOver}`
          : `${transition.overNumber - 1}.${innings.legalBalls % 6}`;

        const description = buildDeterministicDescription({
          batterName,
          bowlerName,
          outcome,
          overDisplay
        });

        const insertedBall = await tx.ball.create({
          data: {
            matchId: match.id,
            matchCycleId: cycle.id,
            inningsId: innings.id,
            seq: nextSeq,
            inningsNumber: innings.inningsNumber,
            overNumber: transition.overNumber,
            ballInOver: transition.ballInOver,
            batterId: strikerId,
            nonStrikerId,
            bowlerId: currentBowlerId,
            runsOffBat: outcome.runsOffBat,
            extraRuns: outcome.extraRuns,
            totalRuns: outcome.totalRuns,
            extraType: outcome.extraType,
            isLegal: outcome.isLegal,
            isWicket: outcome.isWicket,
            wicketType: outcome.wicketType,
            dismissedPlayerId: transition.dismissedPlayerId,
            commentary: description,
            commentarySource: CommentarySource.fallback
          }
        });

        await tx.innings.update({
          where: { id: innings.id },
          data: {
            totalRuns: transition.nextTotalRuns,
            wickets: transition.nextWickets,
            legalBalls: transition.nextLegalBalls,
            extras: transition.nextExtras,
            wides: transition.nextWides,
            noBalls: transition.nextNoBalls,
            strikerId: transition.nextStrikerId,
            nonStrikerId: transition.nextNonStrikerId,
            currentBowlerId: transition.nextBowlerId,
            status: transition.inningsCompleted ? InningsStatus.completed : InningsStatus.in_progress
          }
        });

        // Optional fault-injection hook for verifying transaction rollback safety in integration tests.
        if (options?.beforeCommitHook) {
          await options.beforeCommitHook();
        }

        const totalRunsInOver =
          overBalls.reduce((sum, b) => sum + b.totalRuns, 0) + outcome.totalRuns;
        const events: DomainMatchEvent[] = [];

        if (transition.isFirstBallOfOver) {
          // Atomically lock any pending predictions for this over inside the same row-locked transaction.
          await tx.prediction.updateMany({
            where: {
              matchCycleId: cycle.id,
              inningsNumber: innings.inningsNumber,
              overNumber: transition.overNumber,
              status: 'pending'
            },
            data: {
              status: 'locked',
              lockedAt: new Date()
            }
          });

          events.push({
            type: 'over_started',
            matchId: match.id,
            matchCycleId: cycle.id,
            cycleNumber: cycle.cycleNumber,
            inningsNumber: innings.inningsNumber,
            overNumber: transition.overNumber,
            startingSeq: nextSeq
          });
        }

        events.push({
          type: 'ball_committed',
          id: insertedBall.id,
          matchId: match.id,
          matchCycleId: cycle.id,
          cycleNumber: cycle.cycleNumber,
          inningsNumber: innings.inningsNumber,
          seq: nextSeq,
          overNumber: transition.overNumber,
          ballInOver: transition.ballInOver,
          batterId: insertedBall.batterId,
          batterName,
          bowlerId: insertedBall.bowlerId,
          bowlerName,
          runsOffBat: outcome.runsOffBat,
          extraRuns: outcome.extraRuns,
          totalRuns: outcome.totalRuns,
          extraType: outcome.extraType,
          isLegal: outcome.isLegal,
          isWicket: outcome.isWicket,
          wicketType: outcome.wicketType,
          dismissedPlayerId: insertedBall.dismissedPlayerId,
          inningsRuns: transition.nextTotalRuns,
          inningsWickets: transition.nextWickets,
          inningsLegalBalls: transition.nextLegalBalls,
          overs: formatOvers(transition.nextLegalBalls),
          runRate: calculateRunRate(transition.nextTotalRuns, transition.nextLegalBalls),
          description,
          descriptionSource: 'deterministic',
          isAiGenerated: false,
          createdAt: insertedBall.createdAt.toISOString(),
          committedAt: new Date().toISOString()
        });

        if (transition.completedOver) {
          events.push({
            type: 'over_completed',
            matchId: match.id,
            matchCycleId: cycle.id,
            cycleNumber: cycle.cycleNumber,
            inningsNumber: innings.inningsNumber,
            overNumber: transition.overNumber,
            totalRunsInOver,
            incomplete: transition.completedOverIncomplete,
            endingSeq: nextSeq
          });
        }

        // Lifecycle transitions when innings completes
        if (transition.inningsCompleted) {
          if (innings.inningsNumber === 1) {
            const targetRuns = transition.nextTotalRuns + 1;
            await tx.matchCycle.update({
              where: { id: cycle.id },
              data: { targetRuns }
            });

            const secondInnings = cycle.innings.find((inn) => inn.inningsNumber === 2);
            if (secondInnings) {
              await tx.innings.update({
                where: { id: secondInnings.id },
                data: { status: InningsStatus.in_progress }
              });
            }

            events.push({
              type: 'innings_completed',
              matchId: match.id,
              matchCycleId: cycle.id,
              cycleNumber: cycle.cycleNumber,
              inningsNumber: 1,
              totalRuns: transition.nextTotalRuns,
              wickets: transition.nextWickets,
              legalBalls: transition.nextLegalBalls,
              overs: formatOvers(transition.nextLegalBalls),
              targetRuns
            });
          } else {
            // Innings 2 completed -> finalize current cycle and immediately spin up next cycle
            // while retaining match.id ("demo") and monotonically increasing currentSeq.
            const winnerTeamId =
              transition.matchResult?.winnerTeamSlot === 'batting'
                ? battingTeam.id
                : transition.matchResult?.winnerTeamSlot === 'bowling'
                  ? bowlingTeam.id
                  : null;
            const resultText = transition.matchResult?.marginText ?? 'Match completed';

            await tx.matchCycle.update({
              where: { id: cycle.id },
              data: {
                status: MatchStatus.completed,
                winnerTeamId,
                resultText,
                completedAt: new Date()
              }
            });

            events.push({
              type: 'innings_completed',
              matchId: match.id,
              matchCycleId: cycle.id,
              cycleNumber: cycle.cycleNumber,
              inningsNumber: 2,
              totalRuns: transition.nextTotalRuns,
              wickets: transition.nextWickets,
              legalBalls: transition.nextLegalBalls,
              overs: formatOvers(transition.nextLegalBalls),
              targetRuns: cycle.targetRuns
            });

            const nextCycleNumber = cycle.cycleNumber + 1;
            const nextBatFirstId =
              cycle.battingFirstTeamId === match.teamAId ? match.teamBId : match.teamAId;
            const nextBowlFirstId =
              nextBatFirstId === match.teamAId ? match.teamBId : match.teamAId;
            const nextBatTeam = teamsById.get(nextBatFirstId)!;
            const nextBowlTeam = teamsById.get(nextBowlFirstId)!;
            const nextBatBowlers = getBowlerPool(nextBatTeam.players);
            const nextBowlBowlers = getBowlerPool(nextBowlTeam.players);

            const nextCycle = await tx.matchCycle.create({
              data: {
                matchId: match.id,
                cycleNumber: nextCycleNumber,
                battingFirstTeamId: nextBatFirstId,
                status: MatchStatus.live,
                startedAt: new Date()
              }
            });

            await tx.innings.createMany({
              data: [
                {
                  matchCycleId: nextCycle.id,
                  inningsNumber: 1,
                  battingTeamId: nextBatTeam.id,
                  bowlingTeamId: nextBowlTeam.id,
                  status: InningsStatus.in_progress,
                  strikerId: nextBatTeam.players[0]?.id ?? null,
                  nonStrikerId: nextBatTeam.players[1]?.id ?? null,
                  currentBowlerId: nextBowlBowlers[0] ?? null
                },
                {
                  matchCycleId: nextCycle.id,
                  inningsNumber: 2,
                  battingTeamId: nextBowlTeam.id,
                  bowlingTeamId: nextBatTeam.id,
                  status: InningsStatus.pending,
                  strikerId: nextBowlTeam.players[0]?.id ?? null,
                  nonStrikerId: nextBowlTeam.players[1]?.id ?? null,
                  currentBowlerId: nextBatBowlers[0] ?? null
                }
              ]
            });

            await tx.match.update({
              where: { id: match.id },
              data: {
                activeCycleId: nextCycle.id,
                status: MatchStatus.live
              }
            });

            events.push({
              type: 'match_cycle_completed',
              matchId: match.id,
              completedCycleId: cycle.id,
              completedCycleNumber: cycle.cycleNumber,
              nextCycleId: nextCycle.id,
              nextCycleNumber,
              winnerTeamId,
              resultText
            });
          }
        }

        const remainingLegalBalls = getRemainingLegalBalls(
          match.oversPerInnings,
          transition.nextLegalBalls
        );
        const targetForInn = innings.inningsNumber === 2 ? cycle.targetRuns : null;
        const fastScoreboard = !transition.inningsCompleted
          ? {
              status: MatchStatus.live,
              cycleNumber: cycle.cycleNumber,
              inningsNumber: innings.inningsNumber,
              inningsStatus: InningsStatus.in_progress,
              battingTeamId: battingTeam.id,
              battingTeamName: battingTeam.name,
              battingTeamShortName: battingTeam.shortName,
              bowlingTeamId: bowlingTeam.id,
              bowlingTeamName: bowlingTeam.name,
              bowlingTeamShortName: bowlingTeam.shortName,
              runs: transition.nextTotalRuns,
              wickets: transition.nextWickets,
              legalBalls: transition.nextLegalBalls,
              overs: formatOvers(transition.nextLegalBalls),
              currentOverNumber: getCurrentOverNumber(transition.nextLegalBalls),
              extras: transition.nextExtras,
              wides: transition.nextWides,
              noBalls: transition.nextNoBalls,
              runRate: calculateRunRate(transition.nextTotalRuns, transition.nextLegalBalls),
              targetRuns: targetForInn,
              requiredRunRate: calculateRequiredRunRate(
                targetForInn,
                transition.nextTotalRuns,
                remainingLegalBalls
              ),
              remainingLegalBalls
            }
          : undefined;

        const ballDTO: BallDTO = {
          id: insertedBall.id,
          matchId: insertedBall.matchId,
          matchCycleId: insertedBall.matchCycleId,
          cycleNumber: cycle.cycleNumber,
          seq: insertedBall.seq,
          innings: insertedBall.inningsNumber,
          over: insertedBall.overNumber,
          ballInOver: insertedBall.ballInOver,
          batterId: insertedBall.batterId,
          batterName,
          bowlerId: insertedBall.bowlerId,
          bowlerName,
          runsOffBat: insertedBall.runsOffBat,
          extraRuns: insertedBall.extraRuns,
          runs: insertedBall.totalRuns,
          extraType: insertedBall.extraType,
          isLegal: insertedBall.isLegal,
          isWicket: insertedBall.isWicket,
          wicketType: insertedBall.wicketType,
          dismissedPlayerId: insertedBall.dismissedPlayerId,
          description: insertedBall.commentary,
          descriptionSource: 'deterministic',
          isAiGenerated: false,
          createdAt: insertedBall.createdAt.toISOString()
        };

        return { ball: ballDTO, events, fastScoreboard, inningsCompleted: transition.inningsCompleted };
      },
      { maxWait: 25_000, timeout: 30_000 }
    );

    // Emit timestamp right after COMMIT so commit-to-client latency reflects true post-commit fan-out.
    const commitTimestamp = new Date().toISOString();

    // Fast path: when innings did not complete, we already have the complete authoritative
    // scoreboard snapshot in memory, so publish IMMEDIATELY after commit without waiting for
    // an extra WAN SELECT round-trip before waking WebSocket clients!
    let publishedImmediately = false;
    let fastEvents: DomainMatchEvent[] | null = null;
    if (commitPayload.fastScoreboard) {
      fastEvents = commitPayload.events.map((evt) => {
        if (evt.type !== 'ball_committed') return evt;
        return {
          ...evt,
          committedAt: commitTimestamp,
          scoreboard: { ...commitPayload.fastScoreboard!, lastCompletedResult: null }
        };
      });
      if (options?.onCommitted) {
        options.onCommitted(fastEvents);
        publishedImmediately = true;
      }
    }

    const summary = await this.getMatchSummaryById(matchId);
    if (!summary) {
      throw Errors.notFound(`Match "${matchId}" not found after simulation`);
    }

    const enrichedEvents =
      publishedImmediately && fastEvents
        ? fastEvents
        : commitPayload.events.map((evt) => {
            if (evt.type !== 'ball_committed') return evt;
            const inn = summary.currentInnings;
            return {
              ...evt,
              committedAt: commitTimestamp,
              scoreboard: inn
                ? {
                    status: summary.status,
                    cycleNumber: summary.currentCycle?.cycleNumber ?? evt.cycleNumber,
                    inningsNumber: inn.inningsNumber,
                    inningsStatus: inn.status,
                    battingTeamId: inn.battingTeamId,
                    battingTeamName: inn.battingTeamName,
                    battingTeamShortName: inn.battingTeamShortName,
                    bowlingTeamId: inn.bowlingTeamId,
                    bowlingTeamName: inn.bowlingTeamName,
                    bowlingTeamShortName: inn.bowlingTeamShortName,
                    runs: inn.runs,
                    wickets: inn.wickets,
                    legalBalls: inn.legalBalls,
                    overs: inn.overs,
                    currentOverNumber: inn.currentOverNumber,
                    extras: inn.extras,
                    wides: inn.wides,
                    noBalls: inn.noBalls,
                    runRate: inn.runRate,
                    targetRuns: inn.targetRuns,
                    requiredRunRate: inn.requiredRunRate,
                    remainingLegalBalls: inn.remainingLegalBalls,
                    lastCompletedResult: summary.lastCompletedResult
                  }
                : undefined
            };
          });

    if (!publishedImmediately && options?.onCommitted) {
      options.onCommitted(enrichedEvents);
    }

    return {
      ball: commitPayload.ball,
      match: summary,
      events: enrichedEvents
    };
  }
}
