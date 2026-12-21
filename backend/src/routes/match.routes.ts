import { Router, type RequestHandler } from 'express';
import { createChatController } from '../controllers/chat.controller';
import { createMatchController } from '../controllers/match.controller';
import { createPredictionController } from '../controllers/prediction.controller';
import { requireRole } from '../middleware/auth.middleware';
import { validate } from '../middleware/validate.middleware';
import type { ChatService } from '../services/chat.service';
import type { MatchService } from '../services/match.service';
import type { PredictionService } from '../services/prediction.service';
import { chatBodySchema, chatHistoryQuerySchema } from '../validators/chat.validator';
import { ballsQuerySchema, matchIdParamsSchema } from '../validators/match.validator';
import {
  leaderboardQuerySchema,
  predictionBodySchema
} from '../validators/prediction.validator';

export function createMatchRouter(
  matchService: MatchService,
  predictionService: PredictionService,
  chatService: ChatService,
  authenticate: RequestHandler
): Router {
  const router = Router();
  const matchController = createMatchController(matchService);
  const predictionController = createPredictionController(predictionService);
  const chatController = createChatController(chatService);

  router.get('/', matchController.listMatches);

  router.get(
    '/:id/balls',
    validate({ params: matchIdParamsSchema, query: ballsQuerySchema }),
    matchController.getBalls
  );

  router.get(
    '/:id/scorecard',
    validate({ params: matchIdParamsSchema }),
    matchController.getScorecard
  );

  router.post(
    '/:id/simulate',
    authenticate,
    requireRole('admin'),
    validate({ params: matchIdParamsSchema }),
    matchController.simulate
  );

  // Phase 4: Predictions & Leaderboard
  router.get(
    '/:id/predictions/window',
    validate({ params: matchIdParamsSchema }),
    predictionController.getWindow
  );

  router.get(
    '/:id/predictions/me',
    authenticate,
    requireRole('fan', 'admin'),
    validate({ params: matchIdParamsSchema }),
    predictionController.getMyPredictions
  );

  router.post(
    '/:id/predictions',
    authenticate,
    requireRole('fan', 'admin'),
    validate({ params: matchIdParamsSchema, body: predictionBodySchema }),
    predictionController.createPrediction
  );

  router.get(
    '/:id/leaderboard',
    validate({ params: matchIdParamsSchema, query: leaderboardQuerySchema }),
    predictionController.getLeaderboard
  );

  // Phase 5: Fan Chat (exact POST /api/matches/:id/chat contract + cursor history)
  router.get(
    '/:id/chat',
    validate({ params: matchIdParamsSchema, query: chatHistoryQuerySchema }),
    chatController.getHistory
  );

  router.post(
    '/:id/chat',
    authenticate,
    requireRole('fan', 'admin'),
    validate({ params: matchIdParamsSchema, body: chatBodySchema }),
    chatController.postMessage
  );

  return router;
}
