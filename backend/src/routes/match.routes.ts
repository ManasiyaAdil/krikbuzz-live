import { Router, type RequestHandler } from 'express';
import { createMatchController } from '../controllers/match.controller';
import { requireRole } from '../middleware/auth.middleware';
import { validate } from '../middleware/validate.middleware';
import type { MatchService } from '../services/match.service';
import { ballsQuerySchema, matchIdParamsSchema } from '../validators/match.validator';

export function createMatchRouter(
  matchService: MatchService,
  authenticate: RequestHandler
): Router {
  const router = Router();
  const controller = createMatchController(matchService);

  router.get('/', controller.listMatches);

  router.get(
    '/:id/balls',
    validate({ params: matchIdParamsSchema, query: ballsQuerySchema }),
    controller.getBalls
  );

  router.get(
    '/:id/scorecard',
    validate({ params: matchIdParamsSchema }),
    controller.getScorecard
  );

  router.post(
    '/:id/simulate',
    authenticate,
    requireRole('admin'),
    validate({ params: matchIdParamsSchema }),
    controller.simulate
  );

  return router;
}
