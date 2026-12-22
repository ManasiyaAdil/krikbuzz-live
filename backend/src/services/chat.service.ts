import {
  detectPromptInjection,
  runDeterministicSafetyCheck
} from '../ai/deterministic-moderation';
import { AiProviderUnavailableError, type AiProvider } from '../ai/provider';
import type { ChatRateLimiter } from '../chat/rate-limiter';
import type { AsyncChatRateLimiter } from '../chat/redis-rate-limiter';
import type { Logger } from '../config/logger';
import type { ChatRepository, PublicChatMessageDTO } from '../repositories/chat.repository';
import { AppError, Errors } from '../utils/errors';

export interface ChatRealtimePublisher {
  publishChatMessage(message: PublicChatMessageDTO): void;
}

export class RateLimitError extends AppError {
  public readonly retryAfterSeconds: number;

  constructor(retryAfterSeconds: number) {
    super(
      429,
      `Rate limit exceeded: maximum 5 messages per 10 seconds. Try again in ${retryAfterSeconds}s.`,
      'CHAT_RATE_LIMITED',
      { retryAfterSeconds }
    );
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export interface ChatServiceDeps {
  chatRepository: ChatRepository;
  rateLimiter: ChatRateLimiter | AsyncChatRateLimiter;
  aiProvider: AiProvider;
  realtimePublisher: ChatRealtimePublisher | null;
  logger: Logger;
}

export class ChatService {
  constructor(private readonly deps: ChatServiceDeps) {}

  async listMessages(params: {
    matchId: string;
    limit: number;
    before?: string;
  }): Promise<{ messages: PublicChatMessageDTO[]; nextCursor: string | null }> {
    return this.deps.chatRepository.listApprovedMessages(params);
  }

  /**
   * 9-step chat moderation pipeline:
   *  1. Authenticated caller verified upstream (userId strictly from JWT)
   *  2. Input normalized & validated upstream (1..500 chars)
   *  3. Match existence check (404)
   *  4. Atomic rolling-window rate limit (5 per 10s; counted BEFORE Gemini call)
   *  5. Deterministic high-confidence abuse safeguard (422)
   *  6. Genuine AI moderation provider (422 if blocked; 503 if unavailable/invalid)
   *  7. Fail-closed prompt-injection guard
   *  8. Persist approved message in PostgreSQL (blocked content is NEVER stored publicly)
   *  9. Broadcast non-ball `chat` event over native WebSocket
   */
  async submitMessage(params: {
    matchId: string;
    userId: string;
    text: string;
  }): Promise<PublicChatMessageDTO> {
    const exists = await this.deps.chatRepository.matchExists(params.matchId);
    if (!exists) {
      throw Errors.notFound(`Match "${params.matchId}" not found`);
    }

    // Reserve sliding-window slot BEFORE any external AI call to protect both chat and API quota.
    // Fail-closed in distributed mode if Redis rate limiter is unreachable.
    let rate;
    try {
      rate = await Promise.resolve(this.deps.rateLimiter.consume(params.userId));
    } catch {
      this.deps.logger.error('chat_rate_limiter_unavailable', { matchId: params.matchId });
      throw Errors.serviceUnavailable(
        'Chat service temporarily unavailable (rate limiter offline). Please retry shortly.'
      );
    }
    if (!rate.allowed) {
      throw new RateLimitError(rate.retryAfterSeconds);
    }

    // High-confidence deterministic block (runs fast, even if AI provider is down).
    const deterministicBlock = runDeterministicSafetyCheck(params.text);
    if (deterministicBlock && !deterministicBlock.allowed) {
      this.deps.logger.info('chat_moderated_block', {
        matchId: params.matchId,
        category: deterministicBlock.category,
        source: deterministicBlock.source
      });
      throw Errors.unprocessable(
        'Message blocked by moderation policy for abusive or unsafe content.',
        'MODERATION_REJECTED'
      );
    }

    // Genuine AI moderation (fail-closed: never silently approve on provider outage).
    let decision;
    try {
      decision = await this.deps.aiProvider.moderateChatMessage(params.text);
    } catch (error) {
      if (error instanceof AiProviderUnavailableError) {
        this.deps.logger.warn('chat_moderation_unavailable', {
          matchId: params.matchId,
          code: error.code,
          provider: this.deps.aiProvider.providerName
        });
        throw Errors.serviceUnavailable(
          'Chat moderation service is temporarily unavailable. Your message was not posted; please retry shortly.'
        );
      }
      this.deps.logger.error('chat_moderation_unexpected_error', {
        matchId: params.matchId,
        errorName: error instanceof Error ? error.name : 'UnknownError'
      });
      throw Errors.serviceUnavailable(
        'Chat moderation service is temporarily unavailable. Your message was not posted; please retry shortly.'
      );
    }

    // Defense-in-depth: block obvious prompt injection attempts even if model yielded allowed:true.
    if (!decision.allowed || (decision.allowed && detectPromptInjection(params.text))) {
      const category = decision.allowed ? 'prompt_injection' : decision.category;
      this.deps.logger.info('chat_moderated_block', {
        matchId: params.matchId,
        category,
        source: decision.source,
        model: decision.model,
        latencyMs: decision.latencyMs
      });
      throw Errors.unprocessable(
        'Message blocked by moderation policy for abusive or unsafe content.',
        'MODERATION_REJECTED'
      );
    }

    // Persist ONLY approved message before broadcasting.
    const saved = await this.deps.chatRepository.createApprovedMessage({
      matchId: params.matchId,
      userId: params.userId,
      text: params.text
    });

    this.deps.realtimePublisher?.publishChatMessage(saved);
    return saved;
  }
}
