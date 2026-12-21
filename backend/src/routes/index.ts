import { Router, type RequestHandler } from 'express';
import type { AuthService } from '../services/auth.service';
import type { MatchService } from '../services/match.service';
import { createAdminRouter } from './admin.routes';
import { createAuthRouter } from './auth.routes';
import { createHealthRouter } from './health.routes';
import { createMatchRouter } from './match.routes';

interface ApiRouterDeps {
  authService: AuthService;
  matchService: MatchService;
  authenticate: RequestHandler;
  authRateLimiter: RequestHandler;
}

export function createApiRouter(deps: ApiRouterDeps): Router {
  const router = Router();

  router.use('/health', createHealthRouter());
  router.use('/auth', createAuthRouter(deps.authService, deps.authenticate, deps.authRateLimiter));
  router.use('/matches', createMatchRouter(deps.matchService, deps.authenticate));
  router.use('/admin', createAdminRouter(deps.authenticate));

  return router;
}
