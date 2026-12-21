import type { NextFunction, Request, Response } from 'express';
import type { TokenService } from '../services/token.service';
import type { UserRepository } from '../repositories/user.repository';
import type { UserRole } from '../types/express';
import { Errors } from '../utils/errors';

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header) return null;
  const parts = header.split(' ');
  if (parts.length !== 2 || parts[0]?.toLowerCase() !== 'bearer' || !parts[1]) {
    return null;
  }
  return parts[1].trim();
}

export function createAuthenticateMiddleware(
  tokenService: TokenService,
  userRepository: UserRepository
) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const token = extractBearerToken(req);
      if (!token) {
        throw Errors.unauthorized('Missing or malformed Authorization header');
      }

      const payload = tokenService.verify(token);

      // Re-verify account & authoritative role from database so revoked/demoted tokens
      // cannot retain stale privileges.
      const dbUser = await userRepository.findById(payload.id);
      if (!dbUser) {
        throw Errors.unauthorized('Account not found for provided token');
      }

      req.user = {
        id: dbUser.id,
        email: dbUser.email,
        name: dbUser.name,
        role: dbUser.role
      };
      next();
    } catch (error) {
      next(error);
    }
  };
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(Errors.unauthorized('Authentication required'));
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      next(Errors.forbidden('You do not have permission to perform this action'));
      return;
    }
    next();
  };
}
