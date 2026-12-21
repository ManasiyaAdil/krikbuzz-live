import { Router, type RequestHandler } from 'express';
import type { AuthService } from '../services/auth.service';
import { createAdminRouter } from './admin.routes';
import { createAuthRouter } from './auth.routes';
import { createHealthRouter } from './health.routes';

interface ApiRouterDeps {
  authService: AuthService;
  authenticate: RequestHandler;
  authRateLimiter: RequestHandler;
}

export function createApiRouter(deps: ApiRouterDeps): Router {
  const router = Router();

  router.use('/health', createHealthRouter());
  router.use('/auth', createAuthRouter(deps.authService, deps.authenticate, deps.authRateLimiter));
  router.use('/admin', createAdminRouter(deps.authenticate));

  return router;
}
