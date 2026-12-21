import rateLimit from 'express-rate-limit';

export function createAuthRateLimiter(windowMs: number, max: number) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: 'Too many authentication attempts. Please wait and try again.',
      code: 'RATE_LIMITED'
    }
  });
}
