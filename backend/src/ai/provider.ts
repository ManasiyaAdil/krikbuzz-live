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

export class AiProviderUnavailableError extends Error {
  public readonly code: string;

  constructor(message: string, code = 'AI_UNAVAILABLE') {
    super(message);
    this.name = 'AiProviderUnavailableError';
    this.code = code;
  }
}

/**
 * Reusable AI provider abstraction for:
 * - Phase 5: Chat moderation (implemented)
 * - Phase 6: Commentary, grounded match Q&A, innings summaries (contracts reserved)
 */
export interface AiProvider {
  readonly providerName: string;
  readonly modelName: string;
  isConfigured(): boolean;
  moderateChatMessage(normalizedText: string): Promise<ModerationDecision>;
}
