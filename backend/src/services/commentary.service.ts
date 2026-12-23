import { CommentarySource, CommentaryStatus, type PrismaClient } from '@prisma/client';
import { validateBallCommentary, validateBatchedCommentary } from '../ai/grounding';
import type { AiProvider, BallCommentaryFacts } from '../ai/provider';
import type { Logger } from '../config/logger';
import type { BallCommittedEvent, MatchEventPublisher } from '../cricket/events';

export interface CommentaryRealtimePublisher {
  publishCommentaryUpdated(payload: {
    matchId: string;
    ballSeq: number;
    commentary: string;
    source: 'ai' | 'fallback';
    model?: string | null;
  }): void;
}

export interface CommentaryMetrics {
  enabled: boolean;
  queueDepth: number;
  inFlight: number;
  circuitState: 'closed' | 'open';
  consecutiveFailures: number;
  requestsToday: number;
  dailyBudget: number;
  batchSize: number;
  batchWaitMs: number;
  batchesSent: number;
  avgBatchSize: number;
  aiAccepted: number;
  validationRejected: number;
  fallbackUsed: number;
  lastError: string | null;
}

export interface CommentaryServiceOptions {
  prisma: PrismaClient;
  aiProvider: AiProvider;
  eventPublisher: MatchEventPublisher;
  realtimePublisher: CommentaryRealtimePublisher | null;
  logger: Logger;
  enabled?: boolean;
  maxConcurrent?: number;
  maxQueueSize?: number;
  dailyBudget?: number;
  batchSize?: number;
  batchWaitMs?: number;
  circuitFailureThreshold?: number;
  circuitCooldownMs?: number;
}

interface QueuedCommentaryJob {
  ballId: string;
  matchId: string;
  facts: BallCommentaryFacts;
  deterministicFallback: string;
  attempts: number;
}

/**
 * Asynchronous ball-by-ball AI commentary worker:
 * - Decoupled from ball_committed via setImmediate() so simulator & WS broadcasts NEVER wait.
 * - Bounded queue, bounded concurrency, exponential backoff, circuit breaker, daily request budget.
 * - Validates every AI output semantically against verified ball facts before persistence.
 * - Idempotent DB updates: NEVER overwrites verified `ai` commentary with a late `fallback`.
 */
export class CommentaryService {
  private readonly queue: QueuedCommentaryJob[] = [];
  private readonly queuedBallIds = new Set<string>();
  private inFlight = 0;
  private unsubscribe: (() => void) | null = null;
  private stopping = false;

  private consecutiveFailures = 0;
  private circuitOpenUntil = 0;
  private budgetDayKey = new Date().toISOString().slice(0, 10);
  private requestsToday = 0;

  private aiAccepted = 0;
  private validationRejected = 0;
  private fallbackUsed = 0;
  private batchesSent = 0;
  private batchedBallsTotal = 0;
  private lastError: string | null = null;

  private readonly enabled: boolean;
  private readonly maxConcurrent: number;
  private readonly maxQueueSize: number;
  private readonly dailyBudget: number;
  private readonly batchSize: number;
  private readonly batchWaitMs: number;
  private readonly circuitFailureThreshold: number;
  private readonly circuitCooldownMs: number;
  private batchTimer: NodeJS.Timeout | null = null;

  constructor(private readonly opts: CommentaryServiceOptions) {
    this.enabled = opts.enabled ?? true;
    this.maxConcurrent = opts.maxConcurrent ?? 2;
    this.maxQueueSize = opts.maxQueueSize ?? 60;
    this.dailyBudget = opts.dailyBudget ?? 500;
    this.batchSize = Math.max(1, opts.batchSize ?? 1);
    this.batchWaitMs = Math.max(250, opts.batchWaitMs ?? 4000);
    this.circuitFailureThreshold = opts.circuitFailureThreshold ?? 3;
    this.circuitCooldownMs = opts.circuitCooldownMs ?? 30_000;
  }

  startLifecycleListener(): void {
    if (this.unsubscribe) return;
    this.stopping = false;
    this.unsubscribe = this.opts.eventPublisher.subscribe((event) => {
      if (event.type !== 'ball_committed') return;
      setImmediate(() => {
        this.enqueueFromEvent(event);
      });
    });
  }

  stop(): void {
    this.stopping = true;
    if (this.batchTimer) {
      clearTimeout(this.batchTimer);
      this.batchTimer = null;
    }
    this.unsubscribe?.();
    this.unsubscribe = null;
  }

  getMetrics(): CommentaryMetrics {
    this.rollBudgetDayIfNeeded();
    return {
      enabled: this.enabled,
      queueDepth: this.queue.length,
      inFlight: this.inFlight,
      circuitState: Date.now() < this.circuitOpenUntil ? 'open' : 'closed',
      consecutiveFailures: this.consecutiveFailures,
      requestsToday: this.requestsToday,
      dailyBudget: this.dailyBudget,
      batchSize: this.batchSize,
      batchWaitMs: this.batchWaitMs,
      batchesSent: this.batchesSent,
      avgBatchSize: this.batchesSent > 0 ? Number((this.batchedBallsTotal / this.batchesSent).toFixed(2)) : 0,
      aiAccepted: this.aiAccepted,
      validationRejected: this.validationRejected,
      fallbackUsed: this.fallbackUsed,
      lastError: this.lastError
    };
  }

  enqueueFromEvent(event: BallCommittedEvent): void {
    if (this.stopping) return;
    this.enqueueJob({
      ballId: event.id,
      matchId: event.matchId,
      deterministicFallback: event.description,
      attempts: 0,
      facts: {
        seq: event.seq,
        inningsNumber: event.inningsNumber,
        overNumber: event.overNumber,
        ballInOver: event.ballInOver,
        batterName: event.batterName,
        bowlerName: event.bowlerName,
        runsOffBat: event.runsOffBat,
        extraRuns: event.extraRuns,
        totalRuns: event.totalRuns,
        extraType: event.extraType,
        isLegal: event.isLegal,
        isWicket: event.isWicket,
        wicketType: event.wicketType
      }
    });
  }

  enqueueJob(job: QueuedCommentaryJob): void {
    if (this.queuedBallIds.has(job.ballId)) return;

    // If disabled, unconfigured, budget exhausted, or circuit open -> persist honest deterministic fallback immediately.
    if (!this.canCallAi()) {
      void this.persistFallback(job, this.fallbackReason());
      return;
    }

    if (this.queue.length >= this.maxQueueSize) {
      this.opts.logger.warn('commentary_queue_full_fallback', {
        matchId: job.matchId,
        seq: job.facts.seq,
        queueDepth: this.queue.length
      });
      void this.persistFallback(job, 'queue_full');
      return;
    }

    this.queuedBallIds.add(job.ballId);
    this.queue.push(job);
    this.drain();
  }

  /**
   * Startup restart recovery: finds recent pending balls and queues them safely.
   */
  async recoverPendingCommentary(matchId: string, maxRows = 36): Promise<number> {
    if (!this.enabled || !this.opts.aiProvider.isConfigured()) return 0;
    const rows = await this.opts.prisma.ball.findMany({
      where: {
        matchId,
        commentaryStatus: CommentaryStatus.pending,
        commentarySource: { not: CommentarySource.ai }
      },
      orderBy: { seq: 'desc' },
      take: maxRows,
      select: {
        id: true,
        matchId: true,
        seq: true,
        inningsNumber: true,
        overNumber: true,
        ballInOver: true,
        runsOffBat: true,
        extraRuns: true,
        totalRuns: true,
        extraType: true,
        isLegal: true,
        isWicket: true,
        wicketType: true,
        commentary: true,
        batter: { select: { name: true } },
        bowler: { select: { name: true } }
      }
    });

    for (const r of rows.reverse()) {
      this.enqueueJob({
        ballId: r.id,
        matchId: r.matchId,
        deterministicFallback: r.commentary || 'Delivery recorded.',
        attempts: 0,
        facts: {
          seq: r.seq,
          inningsNumber: r.inningsNumber,
          overNumber: r.overNumber,
          ballInOver: r.ballInOver,
          batterName: r.batter.name,
          bowlerName: r.bowler.name,
          runsOffBat: r.runsOffBat,
          extraRuns: r.extraRuns,
          totalRuns: r.totalRuns,
          extraType: r.extraType,
          isLegal: r.isLegal,
          isWicket: r.isWicket,
          wicketType: r.wicketType
        }
      });
    }
    return rows.length;
  }

  private rollBudgetDayIfNeeded(): void {
    const today = new Date().toISOString().slice(0, 10);
    if (today !== this.budgetDayKey) {
      this.budgetDayKey = today;
      this.requestsToday = 0;
    }
  }

  private canCallAi(): boolean {
    this.rollBudgetDayIfNeeded();
    if (!this.enabled) return false;
    if (!this.opts.aiProvider.isConfigured()) return false;
    if (Date.now() < this.circuitOpenUntil) return false;
    if (this.requestsToday >= this.dailyBudget) return false;
    return true;
  }

  private fallbackReason(): string {
    if (!this.enabled) return 'disabled';
    if (!this.opts.aiProvider.isConfigured()) return 'not_configured';
    if (Date.now() < this.circuitOpenUntil) return 'circuit_open';
    if (this.requestsToday >= this.dailyBudget) return 'daily_budget_exhausted';
    return 'unavailable';
  }

  private drain(): void {
    if (this.stopping || this.queue.length === 0) return;

    const useBatch =
      this.batchSize > 1 && typeof this.opts.aiProvider.generateBatchedBallCommentary === 'function';

    if (useBatch) {
      if (this.inFlight >= this.maxConcurrent) return;
      if (this.queue.length < this.batchSize) {
        if (!this.batchTimer) {
          this.batchTimer = setTimeout(() => {
            this.batchTimer = null;
            this.flushBatch();
          }, this.batchWaitMs);
          this.batchTimer.unref?.();
        }
        return;
      }
      if (this.batchTimer) {
        clearTimeout(this.batchTimer);
        this.batchTimer = null;
      }
      this.flushBatch();
      return;
    }

    while (!this.stopping && this.inFlight < this.maxConcurrent && this.queue.length > 0) {
      const job = this.queue.shift()!;
      this.inFlight += 1;
      void this.processJob(job).finally(() => {
        this.inFlight -= 1;
        this.queuedBallIds.delete(job.ballId);
        this.drain();
      });
    }
  }

  private flushBatch(): void {
    if (this.stopping || this.inFlight >= this.maxConcurrent || this.queue.length === 0) return;
    const jobs = this.queue.splice(0, this.batchSize);
    if (jobs.length === 1) {
      const only = jobs[0]!;
      this.inFlight += 1;
      void this.processJob(only).finally(() => {
        this.inFlight -= 1;
        this.queuedBallIds.delete(only.ballId);
        this.drain();
      });
      return;
    }

    this.inFlight += 1;
    void this.processBatch(jobs).finally(() => {
      this.inFlight -= 1;
      for (const j of jobs) this.queuedBallIds.delete(j.ballId);
      this.drain();
    });
  }

  private async processBatch(jobs: QueuedCommentaryJob[], isRetry = false): Promise<void> {
    if (!this.canCallAi() || !this.opts.aiProvider.generateBatchedBallCommentary) {
      const reason = this.fallbackReason();
      await Promise.all(jobs.map((j) => this.persistFallback(j, reason)));
      return;
    }

    this.requestsToday += 1;
    this.batchesSent += 1;
    this.batchedBallsTotal += jobs.length;
    for (const j of jobs) j.attempts += 1;

    try {
      const batchRes = await this.opts.aiProvider.generateBatchedBallCommentary(
        jobs.map((j) => j.facts)
      );
      this.consecutiveFailures = 0;
      this.lastError = null;
      const checked = validateBatchedCommentary(
        batchRes.items,
        jobs.map((j) => j.facts)
      );
      const jobBySeq = new Map(jobs.map((j) => [j.facts.seq, j]));

      for (const acc of checked.accepted) {
        const job = jobBySeq.get(acc.seq);
        if (!job) continue;
        const persisted = await this.opts.prisma.ball.updateMany({
          where: {
            id: job.ballId,
            NOT: {
              commentarySource: CommentarySource.ai,
              commentaryStatus: CommentaryStatus.completed
            }
          },
          data: {
            commentary: acc.commentary,
            commentarySource: CommentarySource.ai,
            commentaryStatus: CommentaryStatus.completed,
            commentaryModel: batchRes.model ?? this.opts.aiProvider.modelName,
            commentaryGeneratedAt: new Date(),
            commentaryAttempts: job.attempts,
            commentaryError: null
          }
        });
        if (persisted.count > 0) {
          this.aiAccepted += 1;
          this.opts.realtimePublisher?.publishCommentaryUpdated({
            matchId: job.matchId,
            ballSeq: job.facts.seq,
            commentary: acc.commentary,
            source: 'ai',
            model: batchRes.model ?? this.opts.aiProvider.modelName
          });
        }
      }

      for (const rej of checked.rejected) {
        const job = jobBySeq.get(rej.seq);
        if (!job) continue;
        this.validationRejected += 1;
        await this.persistFallback(job, `batch_rejected:${rej.reason}`);
      }
    } catch (error) {
      this.consecutiveFailures += 1;
      const code =
        error && typeof error === 'object' && 'code' in error
          ? String((error as { code?: unknown }).code)
          : 'AI_ERROR';
      this.lastError = code;
      if (this.consecutiveFailures >= this.circuitFailureThreshold) {
        this.circuitOpenUntil = Date.now() + this.circuitCooldownMs;
      }
      // Single bounded retry for transient provider failures (never retry quota/auth/config errors)
      const isRetryable = code === 'AI_UNAVAILABLE' || code === 'AI_TIMEOUT' || code === 'AI_CONCURRENCY_LIMIT';
      if (isRetryable && !isRetry && Date.now() >= this.circuitOpenUntil && !this.stopping && this.canCallAi()) {
        await new Promise((r) => setTimeout(r, 450));
        return this.processBatch(jobs, true);
      }
      await Promise.all(jobs.map((j) => this.persistFallback(j, code)));
    }
  }

  private async processJob(job: QueuedCommentaryJob): Promise<void> {
    if (!this.canCallAi()) {
      await this.persistFallback(job, this.fallbackReason());
      return;
    }

    this.requestsToday += 1;
    job.attempts += 1;

    try {
      const aiRes = await this.opts.aiProvider.generateBallCommentary(job.facts);
      const validation = validateBallCommentary(aiRes.commentary, job.facts);

      if (!validation.valid) {
        this.validationRejected += 1;
        this.consecutiveFailures = 0; // Provider responded; output failed factual grounding.
        this.opts.logger.info('commentary_validation_rejected', {
          matchId: job.matchId,
          seq: job.facts.seq,
          reason: validation.reason,
          model: aiRes.model
        });
        await this.persistFallback(job, `validation_failed:${validation.reason}`);
        return;
      }

      // Provider succeeded & output passed strict factual validation!
      this.consecutiveFailures = 0;
      const persisted = await this.opts.prisma.ball.updateMany({
        where: {
          id: job.ballId,
          // Idempotent guard: never overwrite already-verified AI commentary.
          NOT: {
            commentarySource: CommentarySource.ai,
            commentaryStatus: CommentaryStatus.completed
          }
        },
        data: {
          commentary: aiRes.commentary.trim(),
          commentarySource: CommentarySource.ai,
          commentaryStatus: CommentaryStatus.completed,
          commentaryModel: aiRes.model ?? this.opts.aiProvider.modelName,
          commentaryGeneratedAt: new Date(),
          commentaryAttempts: job.attempts,
          commentaryError: null
        }
      });

      if (persisted.count > 0) {
        this.aiAccepted += 1;
        this.opts.realtimePublisher?.publishCommentaryUpdated({
          matchId: job.matchId,
          ballSeq: job.facts.seq,
          commentary: aiRes.commentary.trim(),
          source: 'ai',
          model: aiRes.model ?? this.opts.aiProvider.modelName
        });
      }
    } catch (error) {
      this.consecutiveFailures += 1;
      const code =
        error && typeof error === 'object' && 'code' in error
          ? String((error as { code?: unknown }).code)
          : 'AI_ERROR';

      if (this.consecutiveFailures >= this.circuitFailureThreshold) {
        this.circuitOpenUntil = Date.now() + this.circuitCooldownMs;
        this.opts.logger.warn('commentary_circuit_opened', {
          matchId: job.matchId,
          consecutiveFailures: this.consecutiveFailures,
          cooldownMs: this.circuitCooldownMs,
          code
        });
      }

      // One quick bounded retry before falling back deterministically
      if (job.attempts < 2 && Date.now() >= this.circuitOpenUntil && !this.stopping) {
        await new Promise((r) => setTimeout(r, 300 * job.attempts));
        return this.processJob(job);
      }

      await this.persistFallback(job, code);
    }
  }

  private async persistFallback(job: QueuedCommentaryJob, reason: string): Promise<void> {
    this.fallbackUsed += 1;
    try {
      // Idempotent guard: NEVER overwrite verified AI commentary with a late fallback!
      await this.opts.prisma.ball.updateMany({
        where: {
          id: job.ballId,
          OR: [
            { commentarySource: null },
            { commentarySource: CommentarySource.fallback }
          ]
        },
        data: {
          commentary: job.deterministicFallback,
          commentarySource: CommentarySource.fallback,
          commentaryStatus: CommentaryStatus.fallback,
          commentaryAttempts: job.attempts,
          commentaryError: reason.slice(0, 180)
        }
      });
    } catch {
      // Commentary persistence failures must never disturb the live match simulator.
    }
  }
}
