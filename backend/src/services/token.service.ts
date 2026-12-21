import jwt, { type SignOptions } from 'jsonwebtoken';
import type { AuthenticatedUser, UserRole } from '../types/express';
import { Errors } from '../utils/errors';

const TOKEN_ISSUER = 'krikbuzz-live';
const TOKEN_AUDIENCE = 'krikbuzz-live-api';

interface JwtPayloadShape {
  sub: string;
  email: string;
  name: string;
  role: UserRole;
  iss?: string;
  aud?: string;
}

export class TokenService {
  constructor(
    private readonly secret: string,
    private readonly expiresIn: string
  ) {
    if (!secret || secret.length < 32) {
      throw new Error('TokenService requires a JWT secret of at least 32 characters');
    }
  }

  sign(user: AuthenticatedUser): string {
    const payload: JwtPayloadShape = {
      sub: user.id,
      email: user.email,
      name: user.name,
      role: user.role
    };

    const options: SignOptions = {
      algorithm: 'HS256',
      expiresIn: this.expiresIn as SignOptions['expiresIn'],
      issuer: TOKEN_ISSUER,
      audience: TOKEN_AUDIENCE
    };

    return jwt.sign(payload, this.secret, options);
  }

  verify(token: string): AuthenticatedUser {
    try {
      const decoded = jwt.verify(token, this.secret, {
        algorithms: ['HS256'],
        issuer: TOKEN_ISSUER,
        audience: TOKEN_AUDIENCE
      }) as JwtPayloadShape;

      if (!decoded.sub || !decoded.email || (decoded.role !== 'fan' && decoded.role !== 'admin')) {
        throw Errors.unauthorized('Invalid authentication token payload');
      }

      return {
        id: decoded.sub,
        email: decoded.email,
        name: decoded.name,
        role: decoded.role
      };
    } catch (error) {
      if (error instanceof jwt.TokenExpiredError) {
        throw Errors.unauthorized('Authentication token has expired');
      }
      if (error instanceof jwt.JsonWebTokenError) {
        throw Errors.unauthorized('Invalid authentication token');
      }
      throw error;
    }
  }
}
