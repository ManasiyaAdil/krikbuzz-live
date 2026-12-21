import express, { type Express } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { GeminiAiProvider } from './ai/gemini.provider';
import { InMemorySlidingWindowRateLimiter } from './chat/rate-limiter';
import type { AppEnv } from './config/env';
import { createLogger, type Logger } from './config/logger';
import { InProcessMatchEventBus, type MatchEventPublisher } from './cricket/events';
import { createAuthenticateMiddleware } from './middleware/auth.middleware';
import { createErrorHandler } from './middleware/error.middleware';
import { notFoundMiddleware } from './middleware/not-found.middleware';
import { createAuthRateLimiter } from './middleware/rate-limit.middleware';
import { requestIdMiddleware } from './middleware/request-id.middleware';
import { PrismaChatRepository } from './repositories/chat.repository';
import { PrismaMatchRepository } from './repositories/match.repository';
import { PrismaPredictionRepository } from './repositories/prediction.repository';
import { getPrismaClient } from './repositories/prisma';
import { PrismaUserRepository, type UserRepository } from './repositories/user.repository';
import { createApiRouter } from './routes';
import { AuthService } from './services/auth.service';
import { ChatService } from './services/chat.service';
import { MatchService } from './services/match.service';
import { PredictionService } from './services/prediction.service';
import { TokenService } from './services/token.service';

export interface AppDependencies {
  env: AppEnv;
  logger?: Logger;
  userRepository?: UserRepository;
  matchService?: MatchService;
  predictionService?: PredictionService;
  chatService?: ChatService;
  eventPublisher?: MatchEventPublisher;
  bcryptRounds?: number;
  disableRateLimit?: boolean;
}

export function createApp(deps: AppDependencies): Express {
  const { env } = deps;
  const logger = deps.logger ?? createLogger(env.LOG_LEVEL);
  const needsPrisma =
    !deps.userRepository ||
    !deps.matchService ||
    !deps.predictionService ||
    !deps.chatService;
  const prisma = needsPrisma ? getPrismaClient() : null;
  const userRepository = deps.userRepository ?? new PrismaUserRepository(prisma!);
  const eventPublisher = deps.eventPublisher ?? new InProcessMatchEventBus();
  const matchService =
    deps.matchService ??
    new MatchService({
      matchRepository: new PrismaMatchRepository(prisma!),
      eventPublisher
    });
  const predictionService =
    deps.predictionService ??
    new PredictionService(
      new PrismaPredictionRepository(prisma!),
      eventPublisher,
      null,
      logger
    );
  const chatService =
    deps.chatService ??
    new ChatService({
      chatRepository: new PrismaChatRepository(prisma!),
      rateLimiter: new InMemorySlidingWindowRateLimiter(5, 10_000),
      aiProvider: new GeminiAiProvider({
        apiKey: env.GEMINI_API_KEY,
        model: env.GEMINI_MODEL
      }),
      realtimePublisher: null,
      logger
    });

  const tokenService = new TokenService(env.JWT_SECRET, env.JWT_EXPIRES_IN);
  const authService = new AuthService(userRepository, tokenService, deps.bcryptRounds);
  const authenticate = createAuthenticateMiddleware(tokenService, userRepository);
  const authRateLimiter = deps.disableRateLimit
    ? (_req: express.Request, _res: express.Response, next: express.NextFunction) => next()
    : createAuthRateLimiter(env.AUTH_RATE_LIMIT_WINDOW_MS, env.AUTH_RATE_LIMIT_MAX);

  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' }
    })
  );

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) {
          callback(null, true);
          return;
        }
        if (env.corsOriginsList.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id']
    })
  );

  app.use(requestIdMiddleware);
  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: false, limit: '100kb' }));

  app.use((req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
      if (req.path === '/api/health' && env.NODE_ENV === 'production') return;
      logger.info('http_request', {
        requestId: req.id,
        method: req.method,
        path: req.originalUrl,
        status: res.statusCode,
        durationMs: Date.now() - start
      });
    });
    next();
  });

  app.use(
    '/api',
    createApiRouter({
      authService,
      matchService,
      predictionService,
      chatService,
      authenticate,
      authRateLimiter
    })
  );

  app.use(notFoundMiddleware);
  app.use(createErrorHandler(logger, env.NODE_ENV));

  return app;
}
