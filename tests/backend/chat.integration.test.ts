import crypto from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import bcrypt from 'bcryptjs';
import WebSocket from 'ws';
import { afterAll, describe, expect, it } from 'vitest';
import type { AiProvider } from '../../backend/src/ai/provider';
import { InMemorySlidingWindowRateLimiter } from '../../backend/src/chat/rate-limiter';
import { createLogger } from '../../backend/src/config/logger';
import { InProcessMatchEventBus } from '../../backend/src/cricket/events';
import { PrismaChatRepository } from '../../backend/src/repositories/chat.repository';
import { PrismaMatchRepository } from '../../backend/src/repositories/match.repository';
import { ChatService } from '../../backend/src/services/chat.service';
import { MatchService } from '../../backend/src/services/match.service';
import { MatchWebSocketHub } from '../../backend/src/ws/hub';
import type { WsServerMessage } from '../../backend/src/ws/protocol';

const testDbUrl = process.env.TEST_DATABASE_URL || '';
const isIsolatedTestDb =
  process.env.RUN_DB_TESTS === 'true' &&
  testDbUrl.startsWith('postgres') &&
  testDbUrl.includes('schema=krikbuzz_test');

describe.skipIf(!isIsolatedTestDb)(
  'Phase 5 Fan Chat Persistence, Isolation, Concurrent Rate Limit & WS Broadcast (isolated krikbuzz_test schema)',
  () => {
    const createdUserIds: string[] = [];
    const createdMessageIds: string[] = [];
    const createdMatchIds: string[] = [];

    afterAll(async () => {
      const { PrismaClient } = await import('@prisma/client');
      const prisma = new PrismaClient({ datasources: { db: { url: testDbUrl } } });
      try {
        if (createdMessageIds.length > 0) {
          await prisma.chatMessage.deleteMany({ where: { id: { in: createdMessageIds } } });
        }
        if (createdMatchIds.length > 0) {
          await prisma.chatMessage.deleteMany({ where: { matchId: { in: createdMatchIds } } });
          await prisma.match.deleteMany({ where: { id: { in: createdMatchIds } } });
        }
        if (createdUserIds.length > 0) {
          await prisma.chatMessage.deleteMany({ where: { userId: { in: createdUserIds } } });
          await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
        }
      } finally {
        await prisma.$disconnect();
      }
    });

    it('persists approved chat, isolates matches, enforces concurrent rolling limit, broadcasts over native WS without seq, never broadcasts blocked msgs, and interleaves safely with live balls', async () => {
      const { PrismaClient } = await import('@prisma/client');
      const prisma = new PrismaClient({ datasources: { db: { url: testDbUrl } } });
      const logger = createLogger('error');
      const bus = new InProcessMatchEventBus();
      const matchRepo = new PrismaMatchRepository(prisma);
      const matchService = new MatchService({ matchRepository: matchRepo, eventPublisher: bus });
      const chatRepo = new PrismaChatRepository(prisma);

      const server = http.createServer((_req, res) => {
        res.statusCode = 404;
        res.end();
      });
      const hub = new MatchWebSocketHub({
        matchRepository: matchRepo,
        eventPublisher: bus,
        logger,
        allowedOrigins: [],
        heartbeatMs: 15_000,
        reconcileIntervalMs: 10_000
      });
      hub.attach(server);
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
      const port = (server.address() as AddressInfo).port;

      // Explicit mock AI provider strictly for isolated DB + WS integration testing.
      const mockAi: AiProvider = {
        providerName: 'mock',
        modelName: 'mock-integration',
        isConfigured: () => true,
        generateBallCommentary: async () => ({ commentary: 'mock ball', source: 'mock' }),
        classifyMatchQuestion: async () => ({ intent: 'unsupported', source: 'mock' }),
        generateInningsSummary: async () => ({ highlights: ['a', 'b', 'c'], source: 'mock' }),
        moderateChatMessage: async (text) => {
          if (text.toLowerCase().includes('abusive-token')) {
            return { allowed: false, category: 'harassment', reason: 'Mock block', source: 'mock' };
          }
          return { allowed: true, category: 'safe', reason: 'Mock approve', source: 'mock' };
        }
      };

      const chatService = new ChatService({
        chatRepository: chatRepo,
        rateLimiter: new InMemorySlidingWindowRateLimiter(5, 10_000),
        aiProvider: mockAi,
        realtimePublisher: hub,
        logger
      });

      const clients: WebSocket[] = [];

      try {
        // Seed temp user + second isolated match for cross-match isolation check
        const demoMatch = await prisma.match.findUniqueOrThrow({ where: { id: 'demo' } });
        const secondMatchId = `chat-iso-${crypto.randomUUID().slice(0, 8)}`;
        await prisma.match.create({
          data: {
            id: secondMatchId,
            title: 'Isolation Match',
            formatLabel: 'Test',
            isSimulated: true,
            status: 'live',
            teamAId: demoMatch.teamAId,
            teamBId: demoMatch.teamBId
          }
        });
        createdMatchIds.push(secondMatchId);

        const hash = await bcrypt.hash('TestPass123!', 4);
        const user = await prisma.user.create({
          data: {
            email: `p5-fan-${crypto.randomUUID()}@example.com`,
            name: 'Chat Tester',
            passwordHash: hash,
            role: 'fan'
          }
        });
        createdUserIds.push(user.id);

        const startSeq = (await matchRepo.getMatchCursor('demo'))!.currentSeq;
        const receivedA: WsServerMessage[] = [];
        const receivedB: WsServerMessage[] = [];

        const connect = (targetMatchId: string, since: number, sink: WsServerMessage[]) =>
          new Promise<WebSocket>((resolve, reject) => {
            const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=${targetMatchId}&since=${since}`);
            clients.push(ws);
            ws.on('message', (raw) => sink.push(JSON.parse(String(raw)) as WsServerMessage));
            ws.once('open', () => resolve(ws));
            ws.once('error', reject);
          });

        const wsDemo = await connect('demo', startSeq, receivedA);
        const wsAlt = await connect(secondMatchId, 0, receivedB);

        // Wait for replay_complete on demo
        await new Promise((r) => setTimeout(r, 250));

        // 1. Blocked message -> throws 422, NEVER persisted, NEVER broadcast
        await expect(
          chatService.submitMessage({
            matchId: 'demo',
            userId: user.id,
            text: 'this contains abusive-token'
          })
        ).rejects.toMatchObject({ statusCode: 422 });

        // 2. Concurrent burst of 6 valid messages -> EXACTLY 4 more succeed (1 already used above = 5 total), 2 fail with 429!
        const concurrent = await Promise.allSettled(
          Array.from({ length: 6 }, (_, i) =>
            chatService.submitMessage({
              matchId: 'demo',
              userId: user.id,
              text: `Concurrent cheer #${i}`
            })
          )
        );
        const fulfilled = concurrent.filter((r) => r.status === 'fulfilled');
        const rejected = concurrent.filter((r) => r.status === 'rejected');
        expect(fulfilled).toHaveLength(4);
        expect(rejected).toHaveLength(2);
        for (const f of fulfilled) {
          createdMessageIds.push(f.value.id);
        }
        for (const rej of rejected) {
          expect((rej.reason as { statusCode?: number }).statusCode).toBe(429);
        }

        // 3. Interleave a live cricket ball right after chat messages -> ball seq strictly increments!
        await matchService.simulateOneDelivery('demo', {
          forcedOutcome: {
            kind: 'single',
            runsOffBat: 1,
            extraRuns: 0,
            totalRuns: 1,
            runningRunsForStrike: 1,
            extraType: 'none',
            isLegal: true,
            isWicket: false,
            wicketType: null
          }
        });

        await new Promise((r) => setTimeout(r, 300));

        // Verify demo client received EXACTLY 4 approved chat messages (NO blocked message, NO `seq` field!)
        const demoChatEvents = receivedA.filter((m) => m.type === 'chat');
        expect(demoChatEvents).toHaveLength(4);
        for (const ev of demoChatEvents) {
          expect((ev as unknown as Record<string, unknown>).seq).toBeUndefined();
          if (ev.type === 'chat') {
            expect(ev.message.text).not.toContain('abusive-token');
            expect((ev.message as unknown as Record<string, unknown>).email).toBeUndefined();
          }
        }

        // Verify ball event arrived cleanly with exact incremented seq = startSeq + 1
        const demoBalls = receivedA.filter((m) => m.type === 'ball');
        expect(demoBalls.some((b) => b.type === 'ball' && b.seq === startSeq + 1)).toBe(true);

        // Verify cross-match isolation: alt match room got ZERO demo chat messages!
        expect(receivedB.filter((m) => m.type === 'chat')).toHaveLength(0);

        // Verify DB history cursor pagination & order
        const page1 = await chatRepo.listApprovedMessages({ matchId: 'demo', limit: 2 });
        expect(page1.messages).toHaveLength(2);
        expect(page1.nextCursor).not.toBeNull();
        const page2 = await chatRepo.listApprovedMessages({
          matchId: 'demo',
          limit: 2,
          before: page1.nextCursor!
        });
        expect(page2.messages).toHaveLength(2);
        const allIds = [...page2.messages, ...page1.messages].map((m) => m.id);
        expect(new Set(allIds).size).toBe(4);
        expect(allIds.every((id) => createdMessageIds.includes(id))).toBe(true);

        // Verify second match has 0 chat rows in PostgreSQL
        const altHistory = await chatRepo.listApprovedMessages({ matchId: secondMatchId, limit: 10 });
        expect(altHistory.messages).toHaveLength(0);

        wsDemo.close();
        wsAlt.close();
      } finally {
        for (const ws of clients) {
          try { ws.close(); } catch {}
        }
        await hub.close();
        await new Promise<void>((res) => server.close(() => res()));
        await prisma.$disconnect();
      }
    }, 60_000);
  }
);
