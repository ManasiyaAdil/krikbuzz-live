import 'dotenv/config';
import http from 'node:http';
import { createApp } from './app';
import { getEnv } from './config/env';
import { createLogger } from './config/logger';
import { disconnectPrisma } from './repositories/prisma';

function bootstrap(): void {
  const env = getEnv();
  const logger = createLogger(env.LOG_LEVEL);

  if (!env.DATABASE_URL) {
    logger.warn(
      'DATABASE_URL is not configured. Health endpoint will work, but authentication and database routes will return HTTP 503 until PostgreSQL is configured.'
    );
  }

  const app = createApp({ env, logger });
  const server = http.createServer(app);

  server.listen(env.PORT, () => {
    logger.info('Krikbuzz Live backend listening', {
      port: env.PORT,
      env: env.NODE_ENV,
      corsOrigins: env.corsOriginsList,
      databaseConfigured: Boolean(env.DATABASE_URL),
      aiConfigured: Boolean(env.GEMINI_API_KEY),
      redisConfigured: Boolean(env.REDIS_URL)
    });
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
        await disconnectPrisma();
        logger.info('HTTP server and database connections closed cleanly');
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
