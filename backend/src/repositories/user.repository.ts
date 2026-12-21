import type { PrismaClient, Role } from '@prisma/client';
import type { UserRole } from '../types/express';

export interface UserRecord {
  id: string;
  email: string;
  passwordHash: string;
  name: string;
  role: UserRole;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateUserData {
  email: string;
  passwordHash: string;
  name: string;
  role: UserRole;
}

export interface UserRepository {
  findByEmail(email: string): Promise<UserRecord | null>;
  findById(id: string): Promise<Omit<UserRecord, 'passwordHash'> | null>;
  create(data: CreateUserData): Promise<Omit<UserRecord, 'passwordHash'>>;
}

export class PrismaUserRepository implements UserRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async findByEmail(email: string): Promise<UserRecord | null> {
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        email: true,
        passwordHash: true,
        name: true,
        role: true,
        createdAt: true,
        updatedAt: true
      }
    });
    if (!user) return null;
    return { ...user, role: user.role as UserRole };
  }

  async findById(id: string): Promise<Omit<UserRecord, 'passwordHash'> | null> {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        createdAt: true,
        updatedAt: true
      }
    });
    if (!user) return null;
    return { ...user, role: user.role as UserRole };
  }

  async create(data: CreateUserData): Promise<Omit<UserRecord, 'passwordHash'>> {
    const user = await this.prisma.user.create({
      data: {
        email: data.email,
        passwordHash: data.passwordHash,
        name: data.name,
        role: data.role as Role
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        createdAt: true,
        updatedAt: true
      }
    });
    return { ...user, role: user.role as UserRole };
  }
}
