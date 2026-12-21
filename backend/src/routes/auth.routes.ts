import { Router, type RequestHandler } from 'express';
import { createAuthController } from '../controllers/auth.controller';
import { validate } from '../middleware/validate.middleware';
import type { AuthService } from '../services/auth.service';
import { loginSchema, signupSchema } from '../validators/auth.validator';

export function createAuthRouter(
  authService: AuthService,
  authenticate: RequestHandler,
  authRateLimiter: RequestHandler
): Router {
  const router = Router();
  const controller = createAuthController(authService);

  router.post('/signup', authRateLimiter, validate({ body: signupSchema }), controller.signup);
  router.post('/login', authRateLimiter, validate({ body: loginSchema }), controller.login);
  router.get('/me', authenticate, controller.me);

  return router;
}
