import 'dotenv/config';
import http from 'node:http';
import { createApp } from './app';
import { getEnv } from './config/env';
import { createLogger } from './config/logger';
import { InProcessMatchEventBus } from './cricket/events';
import { MatchSimulatorScheduler } from './cricket/simulator';
import { PrismaMatchRepository } from './repositories/match.repository';
import { disconnectPrisma, getPrismaClient } from './repositories/prisma';
import { MatchService } from './services/match.service';
import { MatchWebSocketHub } from './ws/hub';

function bootstrap(): void {
  const env = getEnv();
  const logger = createLogger(env.LOG_LEVEL);

  if (!env.DATABASE_URL) {
    logger.warn(
      'DATABASE_URL is not configured. Health endpoint will work, but database routes, simulator, and WebSocket hub are disabled until PostgreSQL is configured.'
    );
  }

  const eventPublisher = new InProcessMatchEventBus();
  const prisma = env.DATABASE_URL ? getPrismaClient() : null;
  const matchRepository = prisma ? new PrismaMatchRepository(prisma) : null;
  const matchService = matchRepository
    ? new MatchService({
        matchRepository,
        eventPublisher
      })
    : undefined;

  const app = createApp({ env, logger, matchService, eventPublisher });
  const server = http.createServer(app);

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
    wsHub.attach(server);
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
      simulatorEnabled: Boolean(simulator),
      demoMatchId: env.DEMO_MATCH_ID,
      ballIntervalMs: env.BALL_INTERVAL_MS,
      aiConfigured: Boolean(env.GEMINI_API_KEY),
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
        if (wsHub) {
          await wsHub.close();
        }
        await disconnectPrisma();
        logger.info('HTTP server, simulator, WebSocket hub, and database closed cleanly');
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

bootstrap();
