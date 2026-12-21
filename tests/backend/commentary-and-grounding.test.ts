import { describe, expect, it, vi } from 'vitest';
import {
  buildDeterministicInningsHighlights,
  validateBallCommentary,
  validateBatchedCommentary,
  validateInningsHighlights
} from '../../backend/src/ai/grounding';
import {
  AiProviderUnavailableError,
  type AiProvider,
  type BallCommentaryFacts,
  type InningsSummaryFacts
} from '../../backend/src/ai/provider';
import { createLogger } from '../../backend/src/config/logger';
import { InProcessMatchEventBus } from '../../backend/src/cricket/events';
import { CommentaryService } from '../../backend/src/services/commentary.service';

const SIX_FACTS: BallCommentaryFacts = {
  seq: 10,
  inningsNumber: 1,
  overNumber: 2,
  ballInOver: 4,
  batterName: 'Aarav Kulkarni',
  bowlerName: 'Sahil Gokhale',
  runsOffBat: 6,
  extraRuns: 0,
  totalRuns: 6,
  extraType: 'none',
  isLegal: true,
  isWicket: false,
  wicketType: null
};

const WIDE_FACTS: BallCommentaryFacts = {
  ...SIX_FACTS,
  seq: 11,
  ballInOver: 0,
  runsOffBat: 0,
  extraRuns: 1,
  totalRuns: 1,
  extraType: 'wide',
  isLegal: false
};

const WICKET_FACTS: BallCommentaryFacts = {
  ...SIX_FACTS,
  seq: 12,
  runsOffBat: 0,
  extraRuns: 0,
  totalRuns: 0,
  isWicket: true,
  wicketType: 'bowled'
};

describe('Ball Commentary Grounding Validator', () => {
  it('accepts strictly grounded single-ball commentary across six, wide, and wicket', () => {
    expect(
      validateBallCommentary('A massive six by Aarav Kulkarni! 6 runs added off Sahil Gokhale.', SIX_FACTS).valid
    ).toBe(true);
    expect(
      validateBallCommentary('Wide ball from Sahil Gokhale. 1 extra added to the total.', WIDE_FACTS).valid
    ).toBe(true);
    expect(
      validateBallCommentary('Bowled! Aarav Kulkarni loses his wicket to Sahil Gokhale.', WICKET_FACTS).valid
    ).toBe(true);
  });

  it('rejects invented shot direction, crowd, speed, weather, and unknown player names', () => {
    expect(validateBallCommentary('Six over mid-wicket by Aarav Kulkarni.', SIX_FACTS).valid).toBe(false);
    expect(validateBallCommentary('Six! The crowd roars in the stadium.', SIX_FACTS).valid).toBe(false);
    expect(validateBallCommentary('Six off a 145 km/h delivery.', SIX_FACTS).valid).toBe(false);
    expect(validateBallCommentary('Six by Virat Kohli!', SIX_FACTS).valid).toBe(false);
    expect(validateBallCommentary('Six in windy weather.', SIX_FACTS).valid).toBe(false);
  });

  it('rejects contradictory wickets, dismissals, extras, and run mismatches', () => {
    expect(validateBallCommentary('Four runs scored by Aarav Kulkarni!', WICKET_FACTS).valid).toBe(false);
    expect(validateBallCommentary('Caught out! Aarav Kulkarni walks back.', WICKET_FACTS).valid).toBe(false);
    expect(validateBallCommentary('Bowled! A huge wicket for Sahil Gokhale.', SIX_FACTS).valid).toBe(false);
    expect(validateBallCommentary('A wide delivery from Sahil Gokhale.', SIX_FACTS).valid).toBe(false);
    expect(validateBallCommentary('No-ball called against Sahil Gokhale.', WIDE_FACTS).valid).toBe(false);
    expect(validateBallCommentary('A single taken by Aarav Kulkarni.', SIX_FACTS).valid).toBe(false);
    expect(validateBallCommentary('A massive six with 42 runs added.', SIX_FACTS).valid).toBe(false);
    // Regression: real Phase 6 browser QA grammar catch ("1 runs.")
    expect(
      validateBallCommentary('Sahil Gokhale bowls to Aarav Kulkarni, 1 runs.', {
        ...SIX_FACTS,
        runsOffBat: 1,
        totalRuns: 1
      }).valid
    ).toBe(false);
  });
});

describe('Innings Summary Highlights Validator', () => {
  const sampleFacts: InningsSummaryFacts = {
    cycleNumber: 3,
    inningsNumber: 1,
    battingTeamName: 'Deccan Volt',
    bowlingTeamName: 'Coastal Titans',
    totalRuns: 52,
    wickets: 2,
    overs: '5.0',
    extras: 3,
    fours: 4,
    sixes: 2,
    runRate: 10.4,
    targetRuns: 53,
    topScorer: { name: 'Aarav Kulkarni', runs: 28, ballsFaced: 14 },
    topWicketTaker: { name: 'Sahil Gokhale', wickets: 2, runsConceded: 18 },
    highestOver: { overNumber: 4, runs: 16 },
    resultText: null
  };

  it('accepts deterministic 3-highlight fallback and valid AI highlights', () => {
    const det = buildDeterministicInningsHighlights(sampleFacts);
    expect(det).toHaveLength(3);
    expect(validateInningsHighlights(det, sampleFacts).valid).toBe(true);
  });

  it('rejects wrong count, duplicate highlights, invented numbers, and crowd details', () => {
    expect(validateInningsHighlights(['Only one', 'Only two'], sampleFacts).valid).toBe(false);
    expect(
      validateInningsHighlights(
        [
          'Deccan Volt scored 52/2.',
          'Deccan Volt scored 52/2.',
          'Aarav Kulkarni hit 28.'
        ],
        sampleFacts
      ).valid
    ).toBe(false);
    expect(
      validateInningsHighlights(
        [
          'Deccan Volt scored 52/2 in 5.0 overs.',
          'Aarav Kulkarni made 99 runs.',
          'Sahil Gokhale took 2 wickets.'
        ],
        sampleFacts
      ).valid
    ).toBe(false);
    expect(
      validateInningsHighlights(
        [
          'Deccan Volt scored 52/2 in 5.0 overs.',
          'The stadium crowd went wild.',
          'Sahil Gokhale took 2 wickets.'
        ],
        sampleFacts
      ).valid
    ).toBe(false);
    // Regression: real Phase 6 live Gemini hallucination ("38 runs off 8 balls, hitting 8 sixes" -> 8*6=48 > 38!)
    const hallFacts: InningsSummaryFacts = {
      ...sampleFacts,
      totalRuns: 52,
      sixes: 8,
      topScorer: { name: 'Siddharth Iyer', runs: 38, ballsFaced: 8, fours: 1, sixes: 5 }
    };
    expect(
      validateInningsHighlights(
        [
          'Coastal Titans scored 52 runs with 0 wickets.',
          'Siddharth Iyer was the top scorer with 38 runs off 8 balls, hitting 8 sixes.',
          'Highest over produced 16 runs.'
        ],
        hallFacts
      ).valid
    ).toBe(false);
    // Phase 7: batting/bowling attribution swap & >10 wickets rejected
    expect(
      validateInningsHighlights(
        [
          'Deccan Volt scored 52/2 in 5.0 overs.',
          'Sahil Gokhale was the top scorer with 28 runs.',
          'Aarav Kulkarni took 2 wickets.'
        ],
        sampleFacts
      ).valid
    ).toBe(false);
    expect(
      validateInningsHighlights(
        [
          'Deccan Volt lost 12 wickets in 5.0 overs.',
          'Aarav Kulkarni scored 28 runs.',
          'Highest over produced 16 runs.'
        ],
        sampleFacts
      ).valid
    ).toBe(false);
  });
});

describe('Micro-Batched Commentary Validation (Phase 7)', () => {
  it('accepts valid per-seq items and rejects foreign seqs, duplicate seqs, missing seqs, and cross-ball leakage', () => {
    const batch = [SIX_FACTS, WIDE_FACTS, WICKET_FACTS];
    const checked = validateBatchedCommentary(
      [
        { seq: 10, commentary: 'A massive six by Aarav Kulkarni! 6 runs added.' },
        { seq: 10, commentary: 'Duplicate seq 10 must be rejected.' },
        { seq: 999, commentary: 'Foreign seq 999 must be rejected.' },
        { seq: 11, commentary: 'A wide delivery from Sahil Gokhale, 1 extra.' }
        // seq 12 intentionally missing
      ],
      batch
    );
    expect(checked.accepted).toHaveLength(2);
    expect(checked.accepted.map((a) => a.seq)).toEqual([10, 11]);
    expect(checked.rejected.map((r) => r.seq).sort((a, b) => a - b)).toEqual([10, 12, 999]);
  });
});

describe('CommentaryService Async Queue, Circuit Breaker & Budget', () => {
  it('validates AI output, never blocks, rejects hallucinated text, trips circuit breaker, and respects daily budget', async () => {
    const updateCalls: Array<{ where: unknown; data: Record<string, unknown> }> = [];
    const mockPrisma = {
      ball: {
        updateMany: vi.fn(async (args: { where: unknown; data: Record<string, unknown> }) => {
          updateCalls.push(args);
          return { count: 1 };
        })
      }
    } as unknown as import('@prisma/client').PrismaClient;

    const published: Array<{ ballSeq: number; source: string }> = [];
    let callNum = 0;
    const mockAi: AiProvider = {
      providerName: 'mock',
      modelName: 'mock-comm',
      isConfigured: () => true,
      moderateChatMessage: async () => ({ allowed: true, category: 'safe', reason: 'ok', source: 'mock' }),
      classifyMatchQuestion: async () => ({ intent: 'unsupported', source: 'mock' }),
      generateInningsSummary: async () => ({ highlights: ['a', 'b', 'c'], source: 'mock' }),
      generateBallCommentary: vi.fn(async () => {
        callNum += 1;
        if (callNum === 1) return { commentary: 'A massive six! 6 runs added.', source: 'mock' as const, model: 'mock-comm' };
        if (callNum === 2) return { commentary: 'Six over mid-wicket into the crowd!', source: 'mock' as const, model: 'mock-comm' };
        throw new AiProviderUnavailableError('Quota hit', 'AI_QUOTA_EXCEEDED');
      })
    };

    const bus = new InProcessMatchEventBus();
    const service = new CommentaryService({
      prisma: mockPrisma,
      aiProvider: mockAi,
      eventPublisher: bus,
      realtimePublisher: {
        publishCommentaryUpdated: (p) => published.push({ ballSeq: p.ballSeq, source: p.source })
      },
      logger: createLogger('error'),
      maxConcurrent: 1,
      circuitFailureThreshold: 2,
      circuitCooldownMs: 60_000,
      dailyBudget: 10
    });

    // Job 1: valid AI commentary
    service.enqueueJob({ ballId: 'id-1', matchId: 'demo', facts: SIX_FACTS, deterministicFallback: 'det 1', attempts: 0 });
    await new Promise((r) => setTimeout(r, 80));

    // Job 2: hallucinated commentary -> rejected, falls back deterministically
    service.enqueueJob({ ballId: 'id-2', matchId: 'demo', facts: { ...SIX_FACTS, seq: 11 }, deterministicFallback: 'det 2', attempts: 0 });
    await new Promise((r) => setTimeout(r, 80));

    // Jobs 3..4: provider fails -> circuit breaker trips open
    service.enqueueJob({ ballId: 'id-3', matchId: 'demo', facts: { ...SIX_FACTS, seq: 12 }, deterministicFallback: 'det 3', attempts: 0 });
    await new Promise((r) => setTimeout(r, 450));
    service.enqueueJob({ ballId: 'id-4', matchId: 'demo', facts: { ...SIX_FACTS, seq: 13 }, deterministicFallback: 'det 4', attempts: 0 });
    await new Promise((r) => setTimeout(r, 80));

    const metrics = service.getMetrics();
    expect(metrics.aiAccepted).toBe(1);
    expect(metrics.validationRejected).toBe(1);
    expect(metrics.circuitState).toBe('open');
    expect(metrics.fallbackUsed).toBeGreaterThanOrEqual(3);
    expect(published).toEqual([{ ballSeq: 10, source: 'ai' }]);
    // Ensure idempotent updateMany guards prevent fallback overwriting AI
    expect(JSON.stringify(updateCalls[1]?.where)).toContain('commentarySource');
  });
});
