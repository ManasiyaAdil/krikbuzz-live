import type { ExtraType, WicketType } from '@prisma/client';
import { z } from 'zod';

export const MODERATION_CATEGORIES = [
  'safe',
  'harassment',
  'threat',
  'hate_speech',
  'insult',
  'sexual_abuse',
  'severe_abuse',
  'obfuscated_abuse',
  'prompt_injection'
] as const;

export type ModerationCategory = (typeof MODERATION_CATEGORIES)[number];

export const moderationResultSchema = z.object({
  allowed: z.boolean(),
  category: z.enum(MODERATION_CATEGORIES),
  reason: z.string().trim().min(1).max(200)
});

export type ModerationDecisionSource = 'gemini' | 'deterministic' | 'mock';

export interface ModerationDecision {
  allowed: boolean;
  category: ModerationCategory;
  reason: string;
  source: ModerationDecisionSource;
  model?: string;
  latencyMs?: number;
}

export interface BallCommentaryFacts {
  seq: number;
  inningsNumber: number;
  overNumber: number;
  ballInOver: number;
  batterName: string;
  bowlerName: string;
  runsOffBat: number;
  extraRuns: number;
  totalRuns: number;
  extraType: ExtraType;
  isLegal: boolean;
  isWicket: boolean;
  wicketType: WicketType | null;
}

export const commentaryOutputSchema = z.object({
  commentary: z.string().trim().min(5).max(160)
});

export const batchedCommentaryOutputSchema = z.object({
  items: z.array(
    z.object({
      seq: z.number().int().positive(),
      commentary: z.string().trim().min(5).max(160)
    })
  )
});

export interface BallCommentaryResult {
  commentary: string;
  source: 'gemini' | 'mock';
  model?: string;
  latencyMs?: number;
}

export interface BatchedCommentaryResult {
  items: Array<{ seq: number; commentary: string }>;
  source: 'gemini' | 'mock';
  model?: string;
  latencyMs?: number;
}

export const ASK_INTENTS = [
  'current_score',
  'top_scorer',
  'batter_stats',
  'top_wicket_taker',
  'bowler_stats',
  'run_rate',
  'required_run_rate',
  'target',
  'boundaries',
  'extras',
  'previous_over',
  'match_result',
  'innings_summary',
  'partnership',
  'team_info',
  'unsupported',
  'prompt_injection'
] as const;

export type AskIntent = (typeof ASK_INTENTS)[number];

export const questionClassificationSchema = z.object({
  intent: z.enum(ASK_INTENTS),
  playerName: z.string().trim().max(80).nullable().optional(),
  cycleScope: z.enum(['current', 'previous']).optional().default('current'),
  inningsNumber: z.number().int().min(1).max(2).nullable().optional()
});

export interface QuestionClassificationResult {
  intent: AskIntent;
  playerName?: string | null;
  cycleScope?: 'current' | 'previous';
  inningsNumber?: number | null;
  source: 'gemini' | 'deterministic' | 'mock';
  model?: string;
  latencyMs?: number;
}

export interface InningsSummaryFacts {
  cycleNumber: number;
  inningsNumber: number;
  battingTeamName: string;
  bowlingTeamName: string;
  totalRuns: number;
  wickets: number;
  overs: string;
  extras: number;
  fours: number;
  sixes: number;
  runRate: number;
  targetRuns: number | null;
  topScorer: { name: string; runs: number; ballsFaced: number; fours?: number; sixes?: number } | null;
  topWicketTaker: { name: string; wickets: number; runsConceded: number } | null;
  highestOver: { overNumber: number; runs: number } | null;
  resultText: string | null;
}

export const inningsSummaryOutputSchema = z.object({
  highlights: z.array(z.string().trim().min(8).max(180)).length(3)
});

export interface InningsSummaryResult {
  highlights: [string, string, string];
  source: 'gemini' | 'mock';
  model?: string;
  latencyMs?: number;
}

export class AiProviderUnavailableError extends Error {
  public readonly code: string;

  constructor(message: string, code = 'AI_UNAVAILABLE') {
    super(message);
    this.name = 'AiProviderUnavailableError';
    this.code = code;
  }
}

/**
 * Reusable AI provider abstraction:
 * - Phase 5: Chat moderation
 * - Phase 6: Async ball commentary, constrained Q&A intent classification, 3-highlight innings summaries
 */
export interface AiProvider {
  readonly providerName: string;
  readonly modelName: string;
  isConfigured(): boolean;
  moderateChatMessage(normalizedText: string): Promise<ModerationDecision>;
  generateBallCommentary(facts: BallCommentaryFacts): Promise<BallCommentaryResult>;
  generateBatchedBallCommentary?(
    batch: BallCommentaryFacts[]
  ): Promise<BatchedCommentaryResult>;
  classifyMatchQuestion(question: string): Promise<QuestionClassificationResult>;
  generateInningsSummary(facts: InningsSummaryFacts): Promise<InningsSummaryResult>;
}
