import { Router, type RequestHandler } from 'express';
import { createAskController } from '../controllers/ask.controller';
import { createChatController } from '../controllers/chat.controller';
import { createMatchController } from '../controllers/match.controller';
import { createPredictionController } from '../controllers/prediction.controller';
import { requireRole } from '../middleware/auth.middleware';
import { validate } from '../middleware/validate.middleware';
import type { AskService } from '../services/ask.service';
import type { ChatService } from '../services/chat.service';
import type { CommentaryService } from '../services/commentary.service';
import type { MatchService } from '../services/match.service';
import type { PredictionService } from '../services/prediction.service';
import type { InningsSummaryService } from '../services/summary.service';
import { askBodySchema } from '../validators/ask.validator';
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
  askService: AskService,
  summaryService: InningsSummaryService | null,
  commentaryService: CommentaryService | null,
  authenticate: RequestHandler
): Router {
  const router = Router();
  const matchController = createMatchController(matchService);
  const predictionController = createPredictionController(predictionService);
  const chatController = createChatController(chatService);
  const askController = createAskController({ askService, summaryService, commentaryService });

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

  // Phase 6: Grounded Ask the Match (exact POST /api/matches/:id/ask contract) + Innings Summaries + Commentary metrics
  router.post(
    '/:id/ask',
    validate({ params: matchIdParamsSchema, body: askBodySchema }),
    askController.ask
  );

  router.get(
    '/:id/summaries',
    validate({ params: matchIdParamsSchema }),
    askController.listSummaries
  );

  router.get(
    '/:id/ai-metrics',
    authenticate,
    requireRole('admin'),
    validate({ params: matchIdParamsSchema }),
    askController.getCommentaryMetrics
  );

  return router;
}
