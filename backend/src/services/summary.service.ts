import { CommentarySource, type PrismaClient } from '@prisma/client';
import {
  buildDeterministicInningsHighlights,
  validateInningsHighlights
} from '../ai/grounding';
import type { AiProvider, InningsSummaryFacts } from '../ai/provider';
import type { Logger } from '../config/logger';
import type { InningsCompletedEvent, MatchEventPublisher } from '../cricket/events';
import { calculateRunRate, formatOvers } from '../cricket/rules';
import { computeBattingStats, computeBowlingStats } from '../cricket/stats';

export interface InningsSummaryDTO {
  id: string;
  inningsId: string;
  matchCycleId: string;
  cycleNumber: number;
  inningsNumber: number;
  battingTeamName: string;
  bowlingTeamName: string;
  totalRuns: number;
  wickets: number;
  overs: string;
  highlights: [string, string, string];
  source: 'ai' | 'fallback';
  model: string | null;
  generatedAt: string;
}

export interface SummaryRealtimePublisher {
  publishInningsSummary(matchId: string, summary: InningsSummaryDTO): void;
}

export interface SummaryServiceOptions {
  prisma: PrismaClient;
  aiProvider: AiProvider;
  eventPublisher: MatchEventPublisher;
  realtimePublisher: SummaryRealtimePublisher | null;
  logger: Logger;
}

/**
 * Good-to-have G2: Asynchronous 3-highlight grounded AI Innings Summary service.
 * Never blocks next innings or next match cycle.
 */
export class InningsSummaryService {
  private unsubscribe: (() => void) | null = null;
  private readonly inFlightInnings = new Set<string>();

  constructor(private readonly opts: SummaryServiceOptions) {}

  startLifecycleListener(): void {
    if (this.unsubscribe) return;
    this.unsubscribe = this.opts.eventPublisher.subscribe((event) => {
      if (event.type !== 'innings_completed') return;
      setImmediate(() => {
        void this.generateForCompletedInnings(event);
      });
    });
  }

  stop(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
  }

  async listSummaries(matchId: string, limit = 6): Promise<InningsSummaryDTO[]> {
    const rows = await this.opts.prisma.inningsSummary.findMany({
      where: { matchCycle: { matchId } },
      orderBy: { createdAt: 'desc' },
      take: Math.min(20, Math.max(1, limit)),
      include: {
        matchCycle: { select: { cycleNumber: true } },
        innings: {
          select: {
            inningsNumber: true,
            totalRuns: true,
            wickets: true,
            legalBalls: true,
            battingTeam: { select: { name: true } },
            bowlingTeam: { select: { name: true } }
          }
        }
      }
    });

    return rows.map((r) => {
      const h = Array.isArray(r.highlights) ? (r.highlights as string[]) : [];
      return {
        id: r.id,
        inningsId: r.inningsId,
        matchCycleId: r.matchCycleId,
        cycleNumber: r.matchCycle.cycleNumber,
        inningsNumber: r.innings.inningsNumber,
        battingTeamName: r.innings.battingTeam.name,
        bowlingTeamName: r.innings.bowlingTeam.name,
        totalRuns: r.innings.totalRuns,
        wickets: r.innings.wickets,
        overs: formatOvers(r.innings.legalBalls),
        highlights: [h[0] ?? '', h[1] ?? '', h[2] ?? ''],
        source: r.source,
        model: r.model,
        generatedAt: (r.generatedAt ?? r.createdAt).toISOString()
      };
    });
  }

  async recoverPendingSummaries(matchId: string, maxRows = 4): Promise<number> {
    const missing = await this.opts.prisma.innings.findMany({
      where: {
        matchCycle: { matchId },
        status: 'completed',
        summary: null
      },
      orderBy: { updatedAt: 'desc' },
      take: maxRows,
      select: {
        matchCycleId: true,
        inningsNumber: true,
        totalRuns: true,
        wickets: true,
        legalBalls: true,
        matchCycle: { select: { cycleNumber: true, targetRuns: true } }
      }
    });

    let recovered = 0;
    for (const inn of missing.reverse()) {
      const res = await this.generateForCompletedInnings({
        type: 'innings_completed',
        matchId,
        matchCycleId: inn.matchCycleId,
        cycleNumber: inn.matchCycle.cycleNumber,
        inningsNumber: inn.inningsNumber,
        totalRuns: inn.totalRuns,
        wickets: inn.wickets,
        legalBalls: inn.legalBalls,
        overs: formatOvers(inn.legalBalls),
        targetRuns: inn.matchCycle.targetRuns
      });
      if (res) recovered += 1;
    }
    return recovered;
  }

  async generateForCompletedInnings(event: InningsCompletedEvent): Promise<InningsSummaryDTO | null> {
    const lockKey = `${event.matchCycleId}:${event.inningsNumber}`;
    if (this.inFlightInnings.has(lockKey)) return null;
    this.inFlightInnings.add(lockKey);

    try {
      const innings = await this.opts.prisma.innings.findUnique({
        where: {
          matchCycleId_inningsNumber: {
            matchCycleId: event.matchCycleId,
            inningsNumber: event.inningsNumber
          }
        },
        include: {
          summary: true,
          matchCycle: { select: { matchId: true, cycleNumber: true, targetRuns: true, resultText: true } },
          battingTeam: { include: { players: { orderBy: { battingOrder: 'asc' } } } },
          bowlingTeam: { include: { players: { orderBy: { battingOrder: 'asc' } } } },
          balls: { orderBy: { seq: 'asc' } }
        }
      });

      if (!innings) return null;
      // Idempotent: return existing summary if already created.
      if (innings.summary) return null;

      const allPlayers = [...innings.battingTeam.players, ...innings.bowlingTeam.players].map((p) => ({
        id: p.id,
        name: p.name,
        role: p.role,
        battingOrder: p.battingOrder,
        isCaptain: p.isCaptain,
        isWicketkeeper: p.isWicketkeeper
      }));
      const ballRecs = innings.balls.map((b) => ({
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

      const batRows = computeBattingStats(ballRecs, allPlayers, null, null);
      const bowlRows = computeBowlingStats(ballRecs, allPlayers, null);

      const overTotals = new Map<number, number>();
      for (const b of innings.balls) {
        overTotals.set(b.overNumber, (overTotals.get(b.overNumber) ?? 0) + b.totalRuns);
      }
      let highestOver: { overNumber: number; runs: number } | null = null;
      for (const [overNumber, runs] of overTotals.entries()) {
        if (!highestOver || runs > highestOver.runs) highestOver = { overNumber, runs };
      }

      const topBat = batRows.length ? [...batRows].sort((a, b) => b.runs - a.runs)[0]! : null;
      const topBowl = bowlRows.length
        ? [...bowlRows].sort((a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded)[0]!
        : null;

      const facts: InningsSummaryFacts = {
        cycleNumber: innings.matchCycle.cycleNumber,
        inningsNumber: innings.inningsNumber,
        battingTeamName: innings.battingTeam.name,
        bowlingTeamName: innings.bowlingTeam.name,
        totalRuns: innings.totalRuns,
        wickets: innings.wickets,
        overs: formatOvers(innings.legalBalls),
        extras: innings.extras,
        fours: innings.balls.filter((b) => b.runsOffBat === 4).length,
        sixes: innings.balls.filter((b) => b.runsOffBat === 6).length,
        runRate: calculateRunRate(innings.totalRuns, innings.legalBalls),
        targetRuns: innings.inningsNumber === 1 ? innings.totalRuns + 1 : innings.matchCycle.targetRuns,
        topScorer:
          topBat && topBat.runs > 0
            ? { name: topBat.name, runs: topBat.runs, ballsFaced: topBat.ballsFaced, fours: topBat.fours, sixes: topBat.sixes }
            : null,
        topWicketTaker:
          topBowl && topBowl.wickets > 0
            ? { name: topBowl.name, wickets: topBowl.wickets, runsConceded: topBowl.runsConceded }
            : null,
        highestOver,
        resultText: innings.matchCycle.resultText
      };

      let highlights: [string, string, string] = buildDeterministicInningsHighlights(facts);
      let source: CommentarySource = CommentarySource.fallback;
      let model: string | null = null;

      if (this.opts.aiProvider.isConfigured()) {
        try {
          const aiRes = await this.opts.aiProvider.generateInningsSummary(facts);
          const check = validateInningsHighlights(aiRes.highlights, facts);
          if (check.valid) {
            highlights = aiRes.highlights;
            source = CommentarySource.ai;
            model = aiRes.model ?? this.opts.aiProvider.modelName;
          } else {
            this.opts.logger.info('summary_validation_rejected', {
              inningsId: innings.id,
              reason: check.reason
            });
          }
        } catch (err) {
          this.opts.logger.warn('summary_ai_unavailable', {
            inningsId: innings.id,
            code: (err as { code?: string }).code ?? 'AI_ERROR'
          });
        }
      }

      const now = new Date();
      const saved = await this.opts.prisma.inningsSummary.upsert({
        where: { inningsId: innings.id },
        create: {
          inningsId: innings.id,
          matchCycleId: innings.matchCycleId,
          highlights,
          source,
          model,
          generatedAt: now
        },
        update: {}
      });

      const dto: InningsSummaryDTO = {
        id: saved.id,
        inningsId: saved.inningsId,
        matchCycleId: saved.matchCycleId,
        cycleNumber: innings.matchCycle.cycleNumber,
        inningsNumber: innings.inningsNumber,
        battingTeamName: innings.battingTeam.name,
        bowlingTeamName: innings.bowlingTeam.name,
        totalRuns: innings.totalRuns,
        wickets: innings.wickets,
        overs: facts.overs,
        highlights,
        source: saved.source,
        model: saved.model,
        generatedAt: (saved.generatedAt ?? saved.createdAt).toISOString()
      };

      this.opts.realtimePublisher?.publishInningsSummary(event.matchId, dto);
      return dto;
    } catch (error) {
      this.opts.logger.error('innings_summary_generation_failed', {
        matchCycleId: event.matchCycleId,
        inningsNumber: event.inningsNumber,
        errorName: error instanceof Error ? error.name : 'UnknownError'
      });
      return null;
    } finally {
      this.inFlightInnings.delete(lockKey);
    }
  }
}
