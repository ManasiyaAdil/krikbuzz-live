import bcrypt from 'bcryptjs';
import type { UserRepository } from '../repositories/user.repository';
import type { AuthenticatedUser } from '../types/express';
import { Errors } from '../utils/errors';
import type { LoginInput, SignupInput } from '../validators/auth.validator';
import type { TokenService } from './token.service';

export interface AuthResponse {
  token: string;
  user: AuthenticatedUser;
}

const DEFAULT_BCRYPT_ROUNDS = 12;

function isPrismaUniqueError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}

export class AuthService {
  constructor(
    private readonly userRepository: UserRepository,
    private readonly tokenService: TokenService,
    private readonly bcryptRounds: number = DEFAULT_BCRYPT_ROUNDS
  ) {}

  async signup(input: SignupInput): Promise<AuthResponse> {
    const email = input.email.trim().toLowerCase();
    const existing = await this.userRepository.findByEmail(email);
    if (existing) {
      throw Errors.conflict('An account with this email already exists', 'EMAIL_ALREADY_EXISTS');
    }

    const passwordHash = await bcrypt.hash(input.password, this.bcryptRounds);

    try {
      // Security rule: public signup ALWAYS assigns role='fan', ignoring any client input.
      const created = await this.userRepository.create({
        email,
        passwordHash,
        name: input.name.trim(),
        role: 'fan'
      });

      const publicUser: AuthenticatedUser = {
        id: created.id,
        email: created.email,
        name: created.name,
        role: 'fan'
      };

      const token = this.tokenService.sign(publicUser);
      return { token, user: publicUser };
    } catch (error) {
      if (isPrismaUniqueError(error)) {
        throw Errors.conflict('An account with this email already exists', 'EMAIL_ALREADY_EXISTS');
      }
      throw error;
    }
  }

  async login(input: LoginInput): Promise<AuthResponse> {
    const email = input.email.trim().toLowerCase();
    const user = await this.userRepository.findByEmail(email);

    // Perform constant-style error messaging to prevent account enumeration.
    if (!user) {
      throw Errors.unauthorized('Invalid email or password');
    }

    const passwordMatches = await bcrypt.compare(input.password, user.passwordHash);
    if (!passwordMatches) {
      throw Errors.unauthorized('Invalid email or password');
    }

    const publicUser: AuthenticatedUser = {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role
    };

    const token = this.tokenService.sign(publicUser);
    return { token, user: publicUser };
  }

  async getCurrentUser(userId: string): Promise<AuthenticatedUser> {
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw Errors.unauthorized('User account no longer exists');
    }
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role
    };
  }
}
