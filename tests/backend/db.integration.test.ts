import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../../backend/src/app';
import { parseEnv } from '../../backend/src/config/env';

const testDbUrl = process.env.TEST_DATABASE_URL || '';
const hasLiveDb =
  process.env.RUN_DB_TESTS === 'true' &&
  testDbUrl.startsWith('postgres') &&
  testDbUrl.includes('schema=krikbuzz_test');

describe.skipIf(!hasLiveDb)(
  'PostgreSQL integration tests (isolated TEST_DATABASE_URL schema only)',
  () => {
    const createdEmails: string[] = [];

    afterAll(async () => {
      if (createdEmails.length === 0) return;
      const { PrismaClient } = await import('@prisma/client');
      const prisma = new PrismaClient({ datasources: { db: { url: testDbUrl } } });
      try {
        await prisma.user.deleteMany({ where: { email: { in: createdEmails } } });
      } finally {
        await prisma.$disconnect();
      }
    });

    it('connects to PostgreSQL and finds the idempotently seeded "demo" match graph', async () => {
      const { PrismaClient } = await import('@prisma/client');
      const prisma = new PrismaClient({ datasources: { db: { url: testDbUrl } } });
      try {
        const demo = await prisma.match.findUnique({
          where: { id: 'demo' },
          include: {
            teamA: { include: { players: true } },
            teamB: { include: { players: true } },
            activeCycle: { include: { innings: true } }
          }
        });

        expect(demo).not.toBeNull();
        expect(demo?.id).toBe('demo');
        expect(demo?.isSimulated).toBe(true);
        expect(demo?.teamA.players).toHaveLength(11);
        expect(demo?.teamB.players).toHaveLength(11);
        expect(demo?.activeCycle?.cycleNumber).toBeGreaterThanOrEqual(1);
        expect(demo?.activeCycle?.innings).toHaveLength(2);
      } finally {
        await prisma.$disconnect();
      }
    });

    it('enforces unique email constraint directly in PostgreSQL', async () => {
      const { PrismaClient } = await import('@prisma/client');
      const prisma = new PrismaClient({ datasources: { db: { url: testDbUrl } } });
      const email = `unique-db-${crypto.randomUUID()}@example.com`;
      createdEmails.push(email);

      try {
        await prisma.user.create({
          data: {
            email,
            passwordHash: await bcrypt.hash('TestPass123!', 4),
            name: 'First DB User',
            role: 'fan'
          }
        });

        await expect(
          prisma.user.create({
            data: {
              email,
              passwordHash: await bcrypt.hash('TestPass456!', 4),
              name: 'Duplicate DB User',
              role: 'fan'
            }
          })
        ).rejects.toMatchObject({ code: 'P2002' });
      } finally {
        await prisma.$disconnect();
      }
    });

    it('runs full signup, role-escalation block, login, /me, and admin 403 against real PostgreSQL', async () => {
      const { PrismaClient } = await import('@prisma/client');
      const prisma = new PrismaClient({ datasources: { db: { url: testDbUrl } } });
      const email = `e2e-db-${crypto.randomUUID()}@example.com`;
      createdEmails.push(email);

      const env = parseEnv({
        NODE_ENV: 'test',
        DATABASE_URL: testDbUrl,
        JWT_SECRET:
          process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 32
            ? process.env.JWT_SECRET
            : 'integration_test_jwt_secret_at_least_32_characters_long',
        FRONTEND_URL: 'http://localhost:5173',
        CORS_ORIGINS: 'http://localhost:5173'
      });

      const { PrismaUserRepository } = await import('../../backend/src/repositories/user.repository');
      const app = createApp({
        env,
        userRepository: new PrismaUserRepository(prisma),
        disableRateLimit: true,
        bcryptRounds: 4
      });

      try {
        const signup = await request(app).post('/api/auth/signup').send({
          email,
          password: 'IntegrationPassword123!',
          name: 'DB Integration Fan',
          role: 'admin'
        });

        expect(signup.status).toBe(201);
        expect(signup.body.user.role).toBe('fan');
        expect(signup.body.user.passwordHash).toBeUndefined();
        expect(signup.body.token).toBeTruthy();

        const stored = await prisma.user.findUnique({ where: { email } });
        expect(stored).not.toBeNull();
        expect(stored?.role).toBe('fan');
        expect(await bcrypt.compare('IntegrationPassword123!', stored!.passwordHash)).toBe(true);

        const login = await request(app).post('/api/auth/login').send({
          email,
          password: 'IntegrationPassword123!'
        });
        expect(login.status).toBe(200);
        expect(login.body.token).toBeTruthy();

        const me = await request(app)
          .get('/api/auth/me')
          .set('Authorization', `Bearer ${login.body.token}`);
        expect(me.status).toBe(200);
        expect(me.body.user.email).toBe(email);

        const adminCheck = await request(app)
          .get('/api/admin/status')
          .set('Authorization', `Bearer ${login.body.token}`);
        expect(adminCheck.status).toBe(403);
      } finally {
        await prisma.$disconnect();
      }
    });
  }
);
