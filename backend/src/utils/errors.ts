export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;
  public readonly isOperational: boolean;

  constructor(
    statusCode: number,
    message: string,
    code = 'APP_ERROR',
    details?: unknown,
    isOperational = true
  ) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = isOperational;
    Error.captureStackTrace?.(this, AppError);
  }
}

export const Errors = {
  badRequest: (message: string, details?: unknown) =>
    new AppError(400, message, 'BAD_REQUEST', details),
  unauthorized: (message = 'Authentication required') =>
    new AppError(401, message, 'UNAUTHORIZED'),
  forbidden: (message = 'Forbidden: insufficient permissions') =>
    new AppError(403, message, 'FORBIDDEN'),
  notFound: (message = 'Resource not found') =>
    new AppError(404, message, 'NOT_FOUND'),
  conflict: (message: string, code = 'CONFLICT') =>
    new AppError(409, message, code),
  unprocessable: (message: string, code = 'UNPROCESSABLE_ENTITY') =>
    new AppError(422, message, code),
  tooManyRequests: (message = 'Too many requests. Please try again later.') =>
    new AppError(429, message, 'RATE_LIMITED'),
  serviceUnavailable: (message = 'Service temporarily unavailable') =>
    new AppError(503, message, 'SERVICE_UNAVAILABLE')
};
