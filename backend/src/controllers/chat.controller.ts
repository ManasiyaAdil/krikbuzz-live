import type { NextFunction, Request, Response } from 'express';
import { RateLimitError, type ChatService } from '../services/chat.service';
import { Errors } from '../utils/errors';
import type { ChatBodyInput } from '../validators/chat.validator';

export function createChatController(chatService: ChatService) {
  return {
    postMessage: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        if (!req.user) {
          throw Errors.unauthorized('Authentication required to post chat messages');
        }
        const matchId = req.params.id!;
        const body = req.body as ChatBodyInput;

        // Sender identity comes strictly from verified JWT (never client-supplied userId/name/role).
        const message = await chatService.submitMessage({
          matchId,
          userId: req.user.id,
          text: body.text
        });

        res.status(201).json({ message });
      } catch (error) {
        if (error instanceof RateLimitError) {
          res.setHeader('Retry-After', String(error.retryAfterSeconds));
        }
        next(error);
      }
    },

    getHistory: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const matchId = req.params.id!;
        const limit = Number(req.query.limit ?? 50);
        const before = typeof req.query.before === 'string' ? req.query.before : undefined;
        const result = await chatService.listMessages({ matchId, limit, before });
        res.status(200).json(result);
      } catch (error) {
        next(error);
      }
    }
  };
}
