import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import type { Logger } from '../config/logger';
import { AppError } from '../utils/errors';

function isDatabaseConnectionError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const name = 'name' in error ? String((error as { name?: unknown }).name) : '';
  const code = 'code' in error ? String((error as { code?: unknown }).code) : '';
  return (
    name === 'PrismaClientInitializationError' ||
    code === 'P1001' ||
    code === 'P1002' ||
    code === 'P1003'
  );
}

export function createErrorHandler(logger: Logger, nodeEnv: string) {
  return (error: unknown, req: Request, res: Response, _next: NextFunction): void => {
    const isProd = nodeEnv === 'production';

    if (error instanceof SyntaxError && 'status' in error && (error as { status?: number }).status === 400) {
      res.status(400).json({
        error: 'Invalid JSON request body',
        code: 'INVALID_JSON',
        requestId: req.id
      });
      return;
    }

    if (error instanceof ZodError) {
      res.status(400).json({
        error: 'Validation failed',
        code: 'BAD_REQUEST',
        details: error.issues.map((i) => ({
          field: i.path.join('.') || 'body',
          message: i.message
        })),
        requestId: req.id
      });
      return;
    }

    if (error instanceof AppError) {
      if (error.statusCode >= 500) {
        logger.error(error.message, {
          requestId: req.id,
          code: error.code,
          path: req.originalUrl
        });
      }
      res.status(error.statusCode).json({
        error: error.message,
        code: error.code,
        ...(error.details !== undefined ? { details: error.details } : {}),
        requestId: req.id
      });
      return;
    }

    if (isDatabaseConnectionError(error)) {
      logger.error('Database unavailable', {
        requestId: req.id,
        path: req.originalUrl,
        method: req.method
      });
      res.status(503).json({
        error: 'Database is currently unavailable. Please verify PostgreSQL is running and configured.',
        code: 'DATABASE_UNAVAILABLE',
        requestId: req.id
      });
      return;
    }

    logger.error('Unhandled server error', {
      requestId: req.id,
      path: req.originalUrl,
      method: req.method,
      errorName: error instanceof Error ? error.name : 'UnknownError',
      ...(!isProd && error instanceof Error ? { message: error.message } : {})
    });

    res.status(500).json({
      error: 'Internal server error',
      code: 'INTERNAL_ERROR',
      requestId: req.id
    });
  };
}
