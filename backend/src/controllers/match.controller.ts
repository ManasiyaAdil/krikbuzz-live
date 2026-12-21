import type { NextFunction, Request, Response } from 'express';
import type { MatchService } from '../services/match.service';

export function createMatchController(matchService: MatchService) {
  return {
    listMatches: async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const matches = await matchService.listMatches();
        res.status(200).json({ matches });
      } catch (error) {
        next(error);
      }
    },

    getBalls: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const matchId = req.params.id!;
        const since = Number(req.query.since ?? 0);
        const balls = await matchService.getBallsSince(matchId, since);
        // Exact mandated response format: {"balls":[...]}
        res.status(200).json({ balls });
      } catch (error) {
        next(error);
      }
    },

    getScorecard: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const matchId = req.params.id!;
        const scorecard = await matchService.getScorecard(matchId);
        res.status(200).json(scorecard);
      } catch (error) {
        next(error);
      }
    },

    simulate: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const matchId = req.params.id!;
        const result = await matchService.simulateOneDelivery(matchId);
        res.status(201).json({
          ball: result.ball,
          match: result.match
        });
      } catch (error) {
        next(error);
      }
    }
  };
}
