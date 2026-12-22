import { Router, type RequestHandler } from 'express';
import type { AskService } from '../services/ask.service';
import type { AuthService } from '../services/auth.service';
import type { ChatService } from '../services/chat.service';
import type { CommentaryService } from '../services/commentary.service';
import type { MatchService } from '../services/match.service';
import type { PredictionService } from '../services/prediction.service';
import type { InningsSummaryService } from '../services/summary.service';
import { createAdminRouter } from './admin.routes';
import { createAuthRouter } from './auth.routes';
import { createHealthRouter } from './health.routes';
import { createMatchRouter } from './match.routes';
import { createPushRouter } from './push.routes';
import type { PushNotificationService } from '../services/push.service';

interface ApiRouterDeps {
  authService: AuthService;
  matchService: MatchService;
  predictionService: PredictionService;
  chatService: ChatService;
  askService: AskService;
  summaryService: InningsSummaryService | null;
  commentaryService: CommentaryService | null;
  pushService: PushNotificationService | null;
  authenticate: RequestHandler;
  authRateLimiter: RequestHandler;
}

export function createApiRouter(deps: ApiRouterDeps): Router {
  const router = Router();

  router.use('/health', createHealthRouter());
  router.use('/auth', createAuthRouter(deps.authService, deps.authenticate, deps.authRateLimiter));
  router.use(
    '/matches',
    createMatchRouter(
      deps.matchService,
      deps.predictionService,
      deps.chatService,
      deps.askService,
      deps.summaryService,
      deps.commentaryService,
      deps.authenticate
    )
  );
  router.use('/admin', createAdminRouter(deps.authenticate));
  router.use('/push', createPushRouter(deps.pushService));

  return router;
}
