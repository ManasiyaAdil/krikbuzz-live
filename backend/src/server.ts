import 'dotenv/config';
import http from 'node:http';
import { DEFAULT_GEMINI_MODEL, GeminiAiProvider } from './ai/gemini.provider';
import { createApp } from './app';
import { InMemorySlidingWindowRateLimiter } from './chat/rate-limiter';
import { getEnv } from './config/env';
import { createLogger } from './config/logger';
import { InProcessMatchEventBus } from './cricket/events';
import { MatchSimulatorScheduler } from './cricket/simulator';
import { PrismaChatRepository } from './repositories/chat.repository';
import { PrismaMatchRepository } from './repositories/match.repository';
import { PrismaPredictionRepository } from './repositories/prediction.repository';
import { disconnectPrisma, getPrismaClient } from './repositories/prisma';
import { AskService } from './services/ask.service';
import { ChatService } from './services/chat.service';
import { CommentaryService } from './services/commentary.service';
import { MatchFactsService } from './services/facts.service';
import { MatchService } from './services/match.service';
import { PredictionService } from './services/prediction.service';
import { InningsSummaryService } from './services/summary.service';
import { MatchWebSocketHub } from './ws/hub';

async function bootstrap(): Promise<void> {
  const env = getEnv();
  const logger = createLogger(env.LOG_LEVEL);

  if (!env.DATABASE_URL) {
    logger.warn(
      'DATABASE_URL is not configured. Health endpoint will work, but database routes, simulator, predictions, chat, and WebSocket hub are disabled until PostgreSQL is configured.'
    );
  }

  const eventPublisher = new InProcessMatchEventBus();
  const prisma = env.DATABASE_URL ? getPrismaClient() : null;
  const matchRepository = prisma ? new PrismaMatchRepository(prisma) : null;
  const predictionRepository = prisma ? new PrismaPredictionRepository(prisma) : null;
  const chatRepository = prisma ? new PrismaChatRepository(prisma) : null;

  const matchService = matchRepository
    ? new MatchService({
        matchRepository,
        eventPublisher
      })
    : undefined;

  let wsHub: MatchWebSocketHub | null = null;
  if (matchRepository) {
    wsHub = new MatchWebSocketHub({
      matchRepository,
      eventPublisher,
      logger,
      allowedOrigins: env.corsOriginsList,
      heartbeatMs: env.WS_HEARTBEAT_MS,
      reconcileIntervalMs: env.WS_RECONCILE_INTERVAL_MS,
      maxConnections: env.WS_MAX_CONNECTIONS,
      maxConnectionsPerIp: env.WS_MAX_CONNECTIONS_PER_IP,
      maxBufferedBytes: env.WS_MAX_BUFFERED_BYTES
    });
  }

  const predictionService = predictionRepository
    ? new PredictionService(predictionRepository, eventPublisher, wsHub, logger)
    : undefined;

  const aiProvider = new GeminiAiProvider({
    apiKey: env.AI_PROVIDER === 'disabled' ? undefined : env.GEMINI_API_KEY,
    model: env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL
  });

  const chatService = chatRepository
    ? new ChatService({
        chatRepository,
        rateLimiter: new InMemorySlidingWindowRateLimiter(5, 10_000),
        aiProvider,
        realtimePublisher: wsHub,
        logger
      })
    : undefined;

  const commentaryService = prisma
    ? new CommentaryService({
        prisma,
        aiProvider,
        eventPublisher,
        realtimePublisher: wsHub,
        logger,
        enabled: env.AI_COMMENTARY_ENABLED,
        maxConcurrent: env.AI_COMMENTARY_CONCURRENCY,
        maxQueueSize: env.AI_COMMENTARY_MAX_QUEUE,
        dailyBudget: env.AI_COMMENTARY_MAX_REQUESTS_PER_DAY,
        batchSize: env.AI_COMMENTARY_BATCH_SIZE,
        batchWaitMs: env.AI_COMMENTARY_BATCH_WAIT_MS
      })
    : undefined;

  const summaryService = prisma
    ? new InningsSummaryService({
        prisma,
        aiProvider,
        eventPublisher,
        realtimePublisher: wsHub,
        logger
      })
    : undefined;

  const askService = prisma
    ? new AskService({
        factsService: new MatchFactsService(prisma),
        aiProvider,
        rateLimiter: new InMemorySlidingWindowRateLimiter(10, 30_000),
        logger
      })
    : undefined;

  const app = createApp({
    env,
    logger,
    matchService,
    predictionService,
    chatService,
    askService,
    summaryService: summaryService ?? null,
    commentaryService: commentaryService ?? null,
    eventPublisher
  });
  const server = http.createServer(app);

  if (wsHub) {
    wsHub.attach(server);
  }

  if (predictionService) {
    predictionService.startLifecycleListener();
    await predictionService.recoverPendingSettlements(env.DEMO_MATCH_ID);
  }

  if (commentaryService) {
    commentaryService.startLifecycleListener();
    void commentaryService.recoverPendingCommentary(env.DEMO_MATCH_ID).catch(() => {});
  }

  if (summaryService) {
    summaryService.startLifecycleListener();
    void summaryService.recoverPendingSummaries(env.DEMO_MATCH_ID).catch(() => {});
  }

  let simulator: MatchSimulatorScheduler | null = null;
  if (env.SIMULATOR_ENABLED && matchService) {
    simulator = new MatchSimulatorScheduler({
      matchId: env.DEMO_MATCH_ID,
      intervalMs: env.BALL_INTERVAL_MS,
      matchService,
      logger
    });
  }

  server.listen(env.PORT, () => {
    logger.info('Krikbuzz Live backend listening', {
      port: env.PORT,
      env: env.NODE_ENV,
      corsOrigins: env.corsOriginsList,
      databaseConfigured: Boolean(env.DATABASE_URL),
      websocketEnabled: Boolean(wsHub),
      predictionsEnabled: Boolean(predictionService),
      chatEnabled: Boolean(chatService),
      simulatorEnabled: Boolean(simulator),
      demoMatchId: env.DEMO_MATCH_ID,
      ballIntervalMs: env.BALL_INTERVAL_MS,
      aiProvider: aiProvider.providerName,
      aiModel: aiProvider.modelName,
      aiConfigured: aiProvider.isConfigured(),
      redisConfigured: Boolean(env.REDIS_URL)
    });
    simulator?.start();
  });

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info('Graceful shutdown initiated', { signal });

    const forceExitTimer = setTimeout(() => {
      logger.error('Forced shutdown after timeout');
      process.exit(1);
    }, 10_000);
    forceExitTimer.unref();

    server.close(async () => {
      try {
        if (simulator) {
          await simulator.stop();
        }
        predictionService?.stopLifecycleListener();
        commentaryService?.stop();
        summaryService?.stop();
        if (wsHub) {
          await wsHub.close();
        }
        await disconnectPrisma();
        logger.info('HTTP server, simulator, predictions, chat, WebSocket hub, and database closed cleanly');
        process.exit(0);
      } catch (error) {
        logger.error('Error during shutdown cleanup', {
          errorName: error instanceof Error ? error.name : 'UnknownError'
        });
        process.exit(1);
      }
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

void bootstrap();
