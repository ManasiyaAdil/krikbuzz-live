import crypto from 'node:crypto';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../backend/src/app';
import { parseEnv } from '../../backend/src/config/env';
import type {
  CreateUserData,
  UserRecord,
  UserRepository
} from '../../backend/src/repositories/user.repository';
import type { PredictionService } from '../../backend/src/services/prediction.service';
import { Errors } from '../../backend/src/utils/errors';

class MemoryUserRepo implements UserRepository {
  private readonly users = new Map<string, UserRecord>();
  async findByEmail(email: string) {
    for (const u of this.users.values()) if (u.email === email) return { ...u };
    return null;
  }
  async findById(id: string) {
    const u = this.users.get(id);
    if (!u) return null;
    const { passwordHash: _p, ...rest } = u;
    return rest;
  }
  async create(data: CreateUserData) {
    const now = new Date();
    const rec: UserRecord = { id: crypto.randomUUID(), ...data, createdAt: now, updatedAt: now };
    this.users.set(rec.id, rec);
    const { passwordHash: _p, ...rest } = rec;
    return rest;
  }
}

function makeApp() {
  const placed = new Set<string>();
  const userRepository = new MemoryUserRepo();
  const predictionService = {
    getWindow: async (matchId: string) => {
      if (matchId !== 'demo') throw Errors.notFound('Match not found');
      return {
        matchId: 'demo',
        matchCycleId: 'c-1',
        cycleNumber: 1,
        currentInnings: 1,
        currentOver: 1,
        currentOverLocked: true,
        oversPerInnings: 5,
        eligibleInnings: 1,
        eligibleOver: 2,
        isOpen: true,
        lockReason: null
      };
    },
    placePrediction: async (params: {
      userId: string;
      matchId: string;
      innings: number;
      over: number;
      bucket: '0-5' | '6-10' | '11+';
    }) => {
      if (params.matchId !== 'demo') throw Errors.notFound('Match not found');
      if (params.innings === 1 && params.over === 1) {
        throw Errors.conflict('Over already started', 'PREDICTION_LOCKED');
      }
      if (params.innings !== 1 || params.over !== 2) {
        throw Errors.conflict('Not eligible', 'OVER_NOT_ELIGIBLE');
      }
      const key = `${params.userId}:${params.innings}:${params.over}`;
      if (placed.has(key)) throw Errors.conflict('Duplicate', 'DUPLICATE_PREDICTION');
      placed.add(key);
      return {
        prediction: {
          id: 'p-1',
          matchId: 'demo',
          matchCycleId: 'c-1',
          cycleNumber: 1,
          innings: params.innings,
          over: params.over,
          bucket: params.bucket,
          status: 'pending',
          actualRuns: null,
          actualBucket: null,
          points: null,
          createdAt: new Date().toISOString(),
          lockedAt: null,
          settledAt: null
        },
        window: await predictionService.getWindow('demo')
      };
    },
    getMyPredictions: async () => ({ predictions: [], totalPoints: 0, correctCount: 0, settledCount: 0 }),
    getLeaderboard: async (matchId: string, scope: 'all' | 'current') => {
      if (matchId !== 'demo') throw Errors.notFound('Match not found');
      return {
        scope,
        cycleNumber: scope === 'current' ? 1 : null,
        leaderboard: [
          { rank: 1, userId: 'u-1', name: 'Aarav Fan', totalPoints: 13, correctCount: 1, settledCount: 2 }
        ]
      };
    }
  } as unknown as PredictionService;

  const env = parseEnv({
    NODE_ENV: 'test',
    JWT_SECRET: 'prediction_contract_test_secret_at_least_32_chars',
    FRONTEND_URL: 'http://localhost:5173',
    CORS_ORIGINS: 'http://localhost:5173'
  });
  const app = createApp({ env, userRepository, predictionService, bcryptRounds: 4, disableRateLimit: true });
  return { app };
}

describe('Predictions & Leaderboard API Contracts', () => {
  it('enforces auth, validates payloads, prevents duplicates/locked/ineligible overs, and hides private info', async () => {
    const { app } = makeApp();

    // Missing token -> 401
    expect(
      (await request(app).post('/api/matches/demo/predictions').send({ innings: 1, over: 2, bucket: '6-10' })).status
    ).toBe(401);

    // Invalid token -> 401
    expect(
      (
        await request(app)
          .post('/api/matches/demo/predictions')
          .set('Authorization', 'Bearer bad.jwt.token')
          .send({ innings: 1, over: 2, bucket: '6-10' })
      ).status
    ).toBe(401);

    const signup = await request(app).post('/api/auth/signup').send({
      email: 'pred-fan@example.com',
      password: 'password123',
      name: 'Pred Fan'
    });
    const token = signup.body.token as string;

    // Invalid bucket / innings / over -> 400
    expect(
      (
        await request(app)
          .post('/api/matches/demo/predictions')
          .set('Authorization', `Bearer ${token}`)
          .send({ innings: 1, over: 2, bucket: '99+' })
      ).status
    ).toBe(400);
    expect(
      (
        await request(app)
          .post('/api/matches/demo/predictions')
          .set('Authorization', `Bearer ${token}`)
          .send({ innings: 3, over: 2, bucket: '6-10' })
      ).status
    ).toBe(400);
    expect(
      (
        await request(app)
          .post('/api/matches/demo/predictions')
          .set('Authorization', `Bearer ${token}`)
          .send({ innings: 1, over: 0, bucket: '6-10' })
      ).status
    ).toBe(400);

    // Unknown match -> 404
    expect(
      (
        await request(app)
          .post('/api/matches/nope/predictions')
          .set('Authorization', `Bearer ${token}`)
          .send({ innings: 1, over: 2, bucket: '6-10' })
      ).status
    ).toBe(404);

    // Already-started over -> 409 PREDICTION_LOCKED
    const locked = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${token}`)
      .send({ innings: 1, over: 1, bucket: '0-5' });
    expect(locked.status).toBe(409);
    expect(locked.body.code).toBe('PREDICTION_LOCKED');

    // Distant future over -> 409 OVER_NOT_ELIGIBLE
    const future = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${token}`)
      .send({ innings: 1, over: 5, bucket: '11+' });
    expect(future.status).toBe(409);
    expect(future.body.code).toBe('OVER_NOT_ELIGIBLE');

    // Valid prediction -> 201 (client-supplied points/status ignored)
    const ok = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${token}`)
      .send({ innings: 1, over: 2, bucket: '6-10', points: 999, status: 'settled' });
    expect(ok.status).toBe(201);
    expect(ok.body.prediction.bucket).toBe('6-10');
    expect(ok.body.prediction.points).toBeNull();
    expect(ok.body.prediction.status).toBe('pending');

    // Duplicate -> 409
    const dup = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${token}`)
      .send({ innings: 1, over: 2, bucket: '0-5' });
    expect(dup.status).toBe(409);
    expect(dup.body.code).toBe('DUPLICATE_PREDICTION');

    // Personal history
    const me = await request(app)
      .get('/api/matches/demo/predictions/me')
      .set('Authorization', `Bearer ${token}`);
    expect(me.status).toBe(200);
    expect(Array.isArray(me.body.predictions)).toBe(true);

    // Public leaderboard exposes NO private fields
    const lb = await request(app).get('/api/matches/demo/leaderboard');
    expect(lb.status).toBe(200);
    expect(lb.body.leaderboard[0].name).toBe('Aarav Fan');
    expect(lb.body.leaderboard[0].email).toBeUndefined();
    expect(lb.body.leaderboard[0].passwordHash).toBeUndefined();
  });
});
