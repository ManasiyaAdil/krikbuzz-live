import type { NextFunction, Request, Response } from 'express';
import type { PredictionService } from '../services/prediction.service';
import { Errors } from '../utils/errors';
import type { PredictionBodyInput } from '../validators/prediction.validator';

export function createPredictionController(predictionService: PredictionService) {
  return {
    createPrediction: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        if (!req.user) {
          throw Errors.unauthorized('Authentication required to place predictions');
        }
        const matchId = req.params.id!;
        const body = req.body as PredictionBodyInput;

        // Server enforces userId from verified JWT — never trusts client-supplied user/role/points.
        const result = await predictionService.placePrediction({
          userId: req.user.id,
          matchId,
          innings: body.innings,
          over: body.over,
          bucket: body.bucket,
          expectedCycleNumber: body.expectedCycleNumber
        });

        res.status(201).json(result);
      } catch (error) {
        next(error);
      }
    },

    getWindow: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const matchId = req.params.id!;
        const window = await predictionService.getWindow(matchId);
        res.status(200).json({ window });
      } catch (error) {
        next(error);
      }
    },

    getMyPredictions: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        if (!req.user) {
          throw Errors.unauthorized('Authentication required');
        }
        const matchId = req.params.id!;
        const result = await predictionService.getMyPredictions(matchId, req.user.id);
        res.status(200).json(result);
      } catch (error) {
        next(error);
      }
    },

    getLeaderboard: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const matchId = req.params.id!;
        const scope = req.query.cycle === 'current' ? 'current' : 'all';
        const result = await predictionService.getLeaderboard(matchId, scope);
        res.status(200).json(result);
      } catch (error) {
        next(error);
      }
    }
  };
}
