import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../backend/src/app';
import { parseEnv } from '../../backend/src/config/env';
import type {
  BallDTO,
  MatchSummaryDTO,
  ScorecardDTO,
  SimulateCommitResult
} from '../../backend/src/repositories/match.repository';
import type {
  CreateUserData,
  UserRecord,
  UserRepository
} from '../../backend/src/repositories/user.repository';
import { Errors } from '../../backend/src/utils/errors';
import type { MatchService } from '../../backend/src/services/match.service';

class InMemoryUserRepo implements UserRepository {
  private readonly items = new Map<string, UserRecord>();

  async findByEmail(email: string) {
    for (const u of this.items.values()) if (u.email === email) return { ...u };
    return null;
  }
  async findById(id: string) {
    const u = this.items.get(id);
    if (!u) return null;
    const { passwordHash: _p, ...rest } = u;
    return rest;
  }
  async create(data: CreateUserData) {
    const now = new Date();
    const rec: UserRecord = { id: crypto.randomUUID(), ...data, createdAt: now, updatedAt: now };
    this.items.set(rec.id, rec);
    const { passwordHash: _p, ...rest } = rec;
    return rest;
  }
  async seedAdmin(email: string, password: string) {
    return this.create({
      email,
      passwordHash: await bcrypt.hash(password, 4),
      name: 'Admin User',
      role: 'admin'
    });
  }
}

function makeFakeMatchService() {
  const balls: BallDTO[] = [
    {
      id: 'b-1',
      matchId: 'demo',
      matchCycleId: 'c-1',
      cycleNumber: 1,
      seq: 1,
      innings: 1,
      over: 1,
      ballInOver: 1,
      batterId: 'p1',
      batterName: 'Aarav Kulkarni',
      bowlerId: 'p2',
      bowlerName: 'Sahil Gokhale',
      runsOffBat: 4,
      extraRuns: 0,
      runs: 4,
      extraType: 'none',
      isLegal: true,
      isWicket: false,
      wicketType: null,
      dismissedPlayerId: null,
      description: '0.1 Sahil Gokhale to Aarav Kulkarni: FOUR!',
      descriptionSource: 'deterministic',
      isAiGenerated: false,
      createdAt: new Date().toISOString()
    },
    {
      id: 'b-2',
      matchId: 'demo',
      matchCycleId: 'c-1',
      cycleNumber: 1,
      seq: 2,
      innings: 1,
      over: 1,
      ballInOver: 2,
      batterId: 'p1',
      batterName: 'Aarav Kulkarni',
      bowlerId: 'p2',
      bowlerName: 'Sahil Gokhale',
      runsOffBat: 1,
      extraRuns: 0,
      runs: 1,
      extraType: 'none',
      isLegal: true,
      isWicket: false,
      wicketType: null,
      dismissedPlayerId: null,
      description: '0.2 Sahil Gokhale to Aarav Kulkarni: 1 run taken.',
      descriptionSource: 'deterministic',
      isAiGenerated: false,
      createdAt: new Date().toISOString()
    }
  ];

  const match: MatchSummaryDTO = {
    id: 'demo',
    title: 'Deccan Volt vs Coastal Titans',
    formatLabel: 'Simulated 5-Over Showcase',
    isSimulated: true,
    status: 'live',
    oversPerInnings: 5,
    currentSeq: 2,
    teamA: { id: 'tA', name: 'Deccan Volt', shortName: 'DVT', primaryColor: '#B9F227' },
    teamB: { id: 'tB', name: 'Coastal Titans', shortName: 'CTN', primaryColor: '#38BDF8' },
    currentCycle: {
      id: 'c-1',
      cycleNumber: 1,
      status: 'live',
      targetRuns: null,
      resultText: null,
      winnerTeamId: null
    },
    currentInnings: {
      id: 'inn-1',
      inningsNumber: 1,
      status: 'in_progress',
      battingTeamId: 'tA',
      battingTeamName: 'Deccan Volt',
      battingTeamShortName: 'DVT',
      bowlingTeamId: 'tB',
      bowlingTeamName: 'Coastal Titans',
      bowlingTeamShortName: 'CTN',
      runs: 5,
      wickets: 0,
      legalBalls: 2,
      overs: '0.2',
      currentOverNumber: 1,
      extras: 0,
      wides: 0,
      noBalls: 0,
      runRate: 15,
      targetRuns: null,
      requiredRunRate: null,
      remainingLegalBalls: 28
    },
    lastCompletedResult: null,
    updatedAt: new Date().toISOString()
  };

  const service = {
    listMatches: async () => [match],
    getMatchById: async (id: string) => {
      if (id !== 'demo') throw Errors.notFound(`Match "${id}" not found`);
      return match;
    },
    getBallsSince: async (id: string, since: number) => {
      if (id !== 'demo') throw Errors.notFound(`Match "${id}" not found`);
      return balls.filter((b) => b.seq > since).sort((a, b) => a.seq - b.seq);
    },
    getScorecard: async (id: string): Promise<ScorecardDTO> => {
      if (id !== 'demo') throw Errors.notFound(`Match "${id}" not found`);
      return {
        matchId: 'demo',
        title: match.title,
        isSimulated: true,
        formatLabel: match.formatLabel,
        status: 'live',
        currentSeq: match.currentSeq,
        cycleNumber: 1,
        targetRuns: null,
        resultText: null,
        innings: []
      };
    },
    simulateOneDelivery: async (id: string): Promise<SimulateCommitResult> => {
      if (id !== 'demo') throw Errors.notFound(`Match "${id}" not found`);
      const nextSeq = match.currentSeq + 1;
      match.currentSeq = nextSeq;
      const newBall: BallDTO = { ...balls[0]!, id: `b-${nextSeq}`, seq: nextSeq, ballInOver: 3, runsOffBat: 2, runs: 2 };
      balls.push(newBall);
      match.currentInnings!.runs += 2;
      match.currentInnings!.legalBalls += 1;
      match.currentInnings!.overs = '0.3';
      return { ball: newBall, match, events: [] };
    }
  } as unknown as MatchService;

  return { service, match, balls };
}

function setup() {
  const userRepository = new InMemoryUserRepo();
  const { service } = makeFakeMatchService();
  const env = parseEnv({
    NODE_ENV: 'test',
    JWT_SECRET: 'api_contract_test_secret_at_least_32_characters_long',
    FRONTEND_URL: 'http://localhost:5173',
    CORS_ORIGINS: 'http://localhost:5173'
  });
  const app = createApp({ env, userRepository, matchService: service, bcryptRounds: 4, disableRateLimit: true });
  return { app, userRepository };
}

describe('Matches, Replay & Simulate API Contracts', () => {
  it('GET /api/matches returns demo match with exact required fields', async () => {
    const { app } = setup();
    const res = await request(app).get('/api/matches');

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.matches)).toBe(true);
    const demo = res.body.matches.find((m: MatchSummaryDTO) => m.id === 'demo');
    expect(demo).toBeDefined();
    expect(demo.isSimulated).toBe(true);
    expect(demo.currentSeq).toBe(2);
    expect(demo.currentInnings.overs).toBe('0.2');
    expect(demo.currentInnings.runs).toBe(5);
  });

  it('GET /api/matches/demo/balls returns ordered balls matching {"balls":[...]} contract', async () => {
    const { app } = setup();

    const all = await request(app).get('/api/matches/demo/balls?since=0');
    expect(all.status).toBe(200);
    expect(all.body.balls.map((b: BallDTO) => b.seq)).toEqual([1, 2]);
    expect(all.body.balls[0].isAiGenerated).toBe(false);

    const partial = await request(app).get('/api/matches/demo/balls?since=1');
    expect(partial.status).toBe(200);
    expect(partial.body.balls.map((b: BallDTO) => b.seq)).toEqual([2]);

    const empty = await request(app).get('/api/matches/demo/balls?since=99');
    expect(empty.status).toBe(200);
    expect(empty.body).toEqual({ balls: [] });
  });

  it('validates invalid since values with 400 and unknown match IDs with 404', async () => {
    const { app } = setup();

    expect((await request(app).get('/api/matches/demo/balls?since=-1')).status).toBe(400);
    expect((await request(app).get('/api/matches/demo/balls?since=abc')).status).toBe(400);
    expect((await request(app).get('/api/matches/demo/balls?since=1.5')).status).toBe(400);
    expect((await request(app).get('/api/matches/unknown-id/balls?since=0')).status).toBe(404);
    expect((await request(app).get('/api/matches/unknown-id/scorecard')).status).toBe(404);
  });

  it('enforces admin-only authorization on POST /api/matches/:id/simulate (401/403/201)', async () => {
    const { app, userRepository } = setup();

    const unauth = await request(app).post('/api/matches/demo/simulate');
    expect(unauth.status).toBe(401);

    const fanSignup = await request(app).post('/api/auth/signup').send({
      email: 'fan-sim@example.com',
      password: 'password123',
      name: 'Fan User'
    });
    const fanSim = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${fanSignup.body.token}`);
    expect(fanSim.status).toBe(403);

    await userRepository.seedAdmin('admin-sim@example.com', 'adminpass123');
    const adminLogin = await request(app).post('/api/auth/login').send({
      email: 'admin-sim@example.com',
      password: 'adminpass123'
    });
    const adminSim = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminLogin.body.token}`);
    expect(adminSim.status).toBe(201);
    expect(adminSim.body.ball.seq).toBe(3);
    expect(adminSim.body.match.currentSeq).toBe(3);
  });
});
