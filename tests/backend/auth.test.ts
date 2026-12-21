import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../backend/src/app';
import { parseEnv } from '../../backend/src/config/env';
import type {
  CreateUserData,
  UserRecord,
  UserRepository
} from '../../backend/src/repositories/user.repository';

// Explicit test double for unit-testing HTTP/service/security behavior without PostgreSQL.
// Real PostgreSQL integration tests live in tests/backend/db.integration.test.ts.
class FakeUserRepository implements UserRepository {
  private readonly users = new Map<string, UserRecord>();

  async findByEmail(email: string): Promise<UserRecord | null> {
    for (const user of this.users.values()) {
      if (user.email === email) return { ...user };
    }
    return null;
  }

  async findById(id: string): Promise<Omit<UserRecord, 'passwordHash'> | null> {
    const user = this.users.get(id);
    if (!user) return null;
    const { passwordHash: _passwordHash, ...rest } = user;
    return { ...rest };
  }

  async create(data: CreateUserData): Promise<Omit<UserRecord, 'passwordHash'>> {
    for (const existing of this.users.values()) {
      if (existing.email === data.email) {
        const err = new Error('Unique constraint failed') as Error & { code: string };
        err.code = 'P2002';
        throw err;
      }
    }
    const now = new Date();
    const record: UserRecord = {
      id: crypto.randomUUID(),
      email: data.email,
      passwordHash: data.passwordHash,
      name: data.name,
      role: data.role,
      createdAt: now,
      updatedAt: now
    };
    this.users.set(record.id, record);
    const { passwordHash: _passwordHash, ...rest } = record;
    return { ...rest };
  }

  async seedAdmin(email: string, password: string, name: string): Promise<UserRecord> {
    const now = new Date();
    const record: UserRecord = {
      id: crypto.randomUUID(),
      email: email.toLowerCase(),
      passwordHash: await bcrypt.hash(password, 4),
      name,
      role: 'admin',
      createdAt: now,
      updatedAt: now
    };
    this.users.set(record.id, record);
    return record;
  }

  getRawByEmail(email: string): UserRecord | undefined {
    for (const user of this.users.values()) {
      if (user.email === email) return user;
    }
    return undefined;
  }
}

const JWT_SECRET = 'unit_test_jwt_secret_at_least_32_characters_long_abc';

function makeTestApp(options?: { disableRateLimit?: boolean; rateLimitMax?: number }) {
  const userRepository = new FakeUserRepository();
  const env = parseEnv({
    NODE_ENV: 'test',
    JWT_SECRET,
    JWT_EXPIRES_IN: '1h',
    FRONTEND_URL: 'http://localhost:5173',
    CORS_ORIGINS: 'http://localhost:5173',
    AUTH_RATE_LIMIT_WINDOW_MS: '60000',
    AUTH_RATE_LIMIT_MAX: String(options?.rateLimitMax ?? 50)
  });

  const app = createApp({
    env,
    userRepository,
    bcryptRounds: 4, // fast only in unit tests; production defaults to 12
    disableRateLimit: options?.disableRateLimit ?? true
  });

  return { app, userRepository };
}

describe('Authentication & Authorization API (unit)', () => {
  it('registers a new fan user, hashes password with bcrypt, returns JWT, and never leaks passwordHash', async () => {
    const { app, userRepository } = makeTestApp();

    const res = await request(app).post('/api/auth/signup').send({
      email: 'FanUser@Example.com',
      password: 'password123',
      name: 'Test User'
    });

    expect(res.status).toBe(201);
    expect(res.body.token).toBeTruthy();
    expect(res.body.user).toEqual({
      id: expect.any(String),
      email: 'fanuser@example.com',
      name: 'Test User',
      role: 'fan'
    });
    expect(res.body.user.passwordHash).toBeUndefined();
    expect(res.body.user.password).toBeUndefined();

    const stored = userRepository.getRawByEmail('fanuser@example.com');
    expect(stored).toBeDefined();
    expect(stored?.passwordHash).not.toBe('password123');
    expect(await bcrypt.compare('password123', stored!.passwordHash)).toBe(true);
  });

  it('prevents role escalation during public signup even if client sends role:"admin"', async () => {
    const { app, userRepository } = makeTestApp();

    const res = await request(app).post('/api/auth/signup').send({
      email: 'attacker@example.com',
      password: 'password123',
      name: 'Mallory',
      role: 'admin'
    });

    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe('fan');
    expect(userRepository.getRawByEmail('attacker@example.com')?.role).toBe('fan');

    const adminAttempt = await request(app)
      .get('/api/admin/status')
      .set('Authorization', `Bearer ${res.body.token}`);

    expect(adminAttempt.status).toBe(403);
  });

  it('rejects duplicate email registration with HTTP 409', async () => {
    const { app } = makeTestApp();

    await request(app).post('/api/auth/signup').send({
      email: 'dup@example.com',
      password: 'password123',
      name: 'First User'
    });

    const dup = await request(app).post('/api/auth/signup').send({
      email: 'DUP@example.com',
      password: 'password456',
      name: 'Second User'
    });

    expect(dup.status).toBe(409);
    expect(dup.body.code).toBe('EMAIL_ALREADY_EXISTS');
  });

  it('validates signup payloads with Zod and returns HTTP 400 with field details', async () => {
    const { app } = makeTestApp();

    const res = await request(app).post('/api/auth/signup').send({
      email: 'not-an-email',
      password: '123',
      name: 'A'
    });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('BAD_REQUEST');
    expect(Array.isArray(res.body.details)).toBe(true);
    expect(res.body.details.length).toBeGreaterThanOrEqual(3);
  });

  it('logs in valid users and rejects invalid credentials with HTTP 401', async () => {
    const { app } = makeTestApp();

    await request(app).post('/api/auth/signup').send({
      email: 'login@example.com',
      password: 'correctpassword',
      name: 'Login Tester'
    });

    const ok = await request(app).post('/api/auth/login').send({
      email: 'login@example.com',
      password: 'correctpassword'
    });
    expect(ok.status).toBe(200);
    expect(ok.body.token).toBeTruthy();
    expect(ok.body.user.email).toBe('login@example.com');
    expect(ok.body.user.role).toBe('fan');

    const badPass = await request(app).post('/api/auth/login').send({
      email: 'login@example.com',
      password: 'wrongpassword'
    });
    expect(badPass.status).toBe(401);

    const unknownUser = await request(app).post('/api/auth/login').send({
      email: 'ghost@example.com',
      password: 'correctpassword'
    });
    expect(unknownUser.status).toBe(401);
    expect(badPass.body.error).toBe(unknownUser.body.error);
  });

  it('validates JWT on /api/auth/me and rejects missing, malformed, or forged tokens', async () => {
    const { app } = makeTestApp();

    const noToken = await request(app).get('/api/auth/me');
    expect(noToken.status).toBe(401);

    const badToken = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer not.a.real.jwt');
    expect(badToken.status).toBe(401);

    const forgedToken = jwt.sign(
      { sub: 'fake-id', email: 'admin@example.com', name: 'Evil', role: 'admin' },
      'wrong_secret_at_least_32_characters_long_123456',
      { issuer: 'krikbuzz-live', audience: 'krikbuzz-live-api' }
    );
    const forgedRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${forgedToken}`);
    expect(forgedRes.status).toBe(401);

    const signup = await request(app).post('/api/auth/signup').send({
      email: 'me@example.com',
      password: 'password123',
      name: 'Me User'
    });
    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${signup.body.token}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.email).toBe('me@example.com');
  });

  it('enforces admin role on /api/admin/status (401 unauth, 403 fan, 200 admin)', async () => {
    const { app, userRepository } = makeTestApp();

    const unauth = await request(app).get('/api/admin/status');
    expect(unauth.status).toBe(401);

    const fanSignup = await request(app).post('/api/auth/signup').send({
      email: 'fan@example.com',
      password: 'password123',
      name: 'Regular Fan'
    });
    const fanRes = await request(app)
      .get('/api/admin/status')
      .set('Authorization', `Bearer ${fanSignup.body.token}`);
    expect(fanRes.status).toBe(403);

    await userRepository.seedAdmin('admin@example.com', 'supersecureadminpass', 'Site Admin');
    const adminLogin = await request(app).post('/api/auth/login').send({
      email: 'admin@example.com',
      password: 'supersecureadminpass'
    });
    expect(adminLogin.status).toBe(200);
    expect(adminLogin.body.user.role).toBe('admin');

    const adminRes = await request(app)
      .get('/api/admin/status')
      .set('Authorization', `Bearer ${adminLogin.body.token}`);
    expect(adminRes.status).toBe(200);
    expect(adminRes.body.status).toBe('authorized');
    expect(adminRes.body.actor.role).toBe('admin');
  });

  it('enforces auth rate limiting when threshold is exceeded', async () => {
    const { app } = makeTestApp({ disableRateLimit: false, rateLimitMax: 2 });

    await request(app).post('/api/auth/login').send({ email: 'a@b.com', password: 'x' });
    await request(app).post('/api/auth/login').send({ email: 'a@b.com', password: 'x' });
    const limited = await request(app).post('/api/auth/login').send({ email: 'a@b.com', password: 'x' });

    expect(limited.status).toBe(429);
    expect(limited.body.code).toBe('RATE_LIMITED');
  });

  it('rejects disallowed CORS origins and allows configured origins', async () => {
    const { app } = makeTestApp();

    const allowed = await request(app)
      .get('/api/health')
      .set('Origin', 'http://localhost:5173');
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:5173');

    const blocked = await request(app)
      .get('/api/health')
      .set('Origin', 'https://evil.example.com');
    expect(blocked.headers['access-control-allow-origin']).toBeUndefined();
  });
});
