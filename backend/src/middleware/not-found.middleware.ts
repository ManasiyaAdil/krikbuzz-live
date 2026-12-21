import type { NextFunction, Request, Response } from 'express';
import { Errors } from '../utils/errors';

export function notFoundMiddleware(req: Request, _res: Response, next: NextFunction): void {
  next(Errors.notFound(`Route not found: ${req.method} ${req.originalUrl}`));
}
