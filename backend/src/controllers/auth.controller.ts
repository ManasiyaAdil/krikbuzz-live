import type { NextFunction, Request, Response } from 'express';
import type { AuthService } from '../services/auth.service';
import type { LoginInput, SignupInput } from '../validators/auth.validator';
import { Errors } from '../utils/errors';

export function createAuthController(authService: AuthService) {
  return {
    signup: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const result = await authService.signup(req.body as SignupInput);
        res.status(201).json(result);
      } catch (error) {
        next(error);
      }
    },

    login: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const result = await authService.login(req.body as LoginInput);
        res.status(200).json(result);
      } catch (error) {
        next(error);
      }
    },

    me: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        if (!req.user) {
          throw Errors.unauthorized();
        }
        const user = await authService.getCurrentUser(req.user.id);
        res.status(200).json({ user });
      } catch (error) {
        next(error);
      }
    }
  };
}
