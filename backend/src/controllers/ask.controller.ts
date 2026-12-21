import type { NextFunction, Request, Response } from 'express';
import { AskRateLimitError, type AskService } from '../services/ask.service';
import type { CommentaryService } from '../services/commentary.service';
import type { InningsSummaryService } from '../services/summary.service';
import type { AskBodyInput } from '../validators/ask.validator';

export function createAskController(deps: {
  askService: AskService;
  summaryService: InningsSummaryService | null;
  commentaryService: CommentaryService | null;
}) {
  return {
    ask: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const matchId = req.params.id!;
        const body = req.body as AskBodyInput;
        const clientIp =
          (typeof req.headers['x-forwarded-for'] === 'string'
            ? req.headers['x-forwarded-for'].split(',')[0]?.trim()
            : req.ip) || 'unknown';

        const result = await deps.askService.ask({
          matchId,
          question: body.question,
          clientKey: `ask:${clientIp}`
        });

        // Preserves exact required `{"answer":"..."}` contract while exposing safe source/cycle context.
        res.status(200).json({
          answer: result.answer,
          source: result.source,
          cycleNumber: result.cycleNumber ?? null
        });
      } catch (error) {
        if (error instanceof AskRateLimitError) {
          res.setHeader('Retry-After', String(error.retryAfterSeconds));
        }
        next(error);
      }
    },

    listSummaries: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const matchId = req.params.id!;
        const summaries = deps.summaryService
          ? await deps.summaryService.listSummaries(matchId, 6)
          : [];
        res.status(200).json({ summaries });
      } catch (error) {
        next(error);
      }
    },

    getCommentaryMetrics: (_req: Request, res: Response): void => {
      const metrics = deps.commentaryService?.getMetrics() ?? null;
      res.status(200).json({ commentary: metrics });
    }
  };
}
