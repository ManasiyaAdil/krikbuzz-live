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

function bootstrap(): void {
  const env = getEnv();
  const logger = createLogger(env.LOG_LEVEL);

  if (!env.DATABASE_URL) {
    logger.warn(
      'DATABASE_URL is not configured. Health endpoint will work, but database routes and match simulator are disabled until PostgreSQL is configured.'
    );
  }

  const eventPublisher = new InProcessMatchEventBus();
  const prisma = env.DATABASE_URL ? getPrismaClient() : null;
  const matchService = prisma
    ? new MatchService({
        matchRepository: new PrismaMatchRepository(prisma),
        eventPublisher
      })
    : undefined;

  const app = createApp({ env, logger, matchService, eventPublisher });
  const server = http.createServer(app);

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
        await disconnectPrisma();
        logger.info('HTTP server, simulator, and database connections closed cleanly');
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
