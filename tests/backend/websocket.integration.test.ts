import http from 'node:http';
import type { AddressInfo } from 'node:net';
import WebSocket from 'ws';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createLogger } from '../../backend/src/config/logger';
import { InProcessMatchEventBus } from '../../backend/src/cricket/events';
import { PrismaMatchRepository } from '../../backend/src/repositories/match.repository';
import { MatchService } from '../../backend/src/services/match.service';
import { MatchWebSocketHub } from '../../backend/src/ws/hub';
import type { WsBallMessage, WsServerMessage } from '../../backend/src/ws/protocol';

const testDbUrl = process.env.TEST_DATABASE_URL || '';
const isIsolatedTestDb =
  process.env.RUN_DB_TESTS === 'true' &&
  testDbUrl.startsWith('postgres') &&
  testDbUrl.includes('schema=krikbuzz_test');

function expectUpgradeStatus(url: string, headers?: Record<string, string>): Promise<number> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, { headers });
    ws.on('open', () => {
      ws.close();
      resolve(101);
    });
    ws.on('unexpected-response', (_req, res) => {
      resolve(res.statusCode ?? 0);
    });
    ws.on('error', () => {
      // unexpected-response already resolves
    });
    setTimeout(() => reject(new Error(`Upgrade timeout for ${url}`)), 5000);
  });
}

function connectClient(url: string): Promise<{
  ws: WebSocket;
  messages: WsServerMessage[];
  balls: WsBallMessage[];
  waitForReplayComplete: () => Promise<void>;
  waitForSeq: (seq: number, timeoutMs?: number) => Promise<WsBallMessage>;
}> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const messages: WsServerMessage[] = [];
    const balls: WsBallMessage[] = [];
    let replayDone = false;
    let replayWaiters: Array<() => void> = [];
    let seqWaiters: Array<{ seq: number; fn: (b: WsBallMessage) => void }> = [];

    ws.on('message', (raw) => {
      const msg = JSON.parse(String(raw)) as WsServerMessage;
      messages.push(msg);
      if (msg.type === 'ball') {
        balls.push(msg);
        const remaining: typeof seqWaiters = [];
        for (const w of seqWaiters) {
          if (msg.seq >= w.seq) w.fn(msg);
          else remaining.push(w);
        }
        seqWaiters = remaining;
      } else if (msg.type === 'replay_complete') {
        replayDone = true;
        for (const fn of replayWaiters) fn();
        replayWaiters = [];
      }
    });

    ws.on('open', () => {
      resolve({
        ws,
        messages,
        balls,
        waitForReplayComplete: () =>
          replayDone
            ? Promise.resolve()
            : new Promise<void>((res, rej) => {
                const t = setTimeout(() => rej(new Error('replay_complete timeout')), 15_000);
                replayWaiters.push(() => {
                  clearTimeout(t);
                  res();
                });
              }),
        waitForSeq: (seq: number, timeoutMs = 15_000) => {
          const hit = balls.find((b) => b.seq >= seq);
          if (hit) return Promise.resolve(hit);
          return new Promise<WsBallMessage>((res, rej) => {
            const t = setTimeout(() => rej(new Error(`Timed out waiting for seq ${seq}`)), timeoutMs);
            seqWaiters.push({
              seq,
              fn: (b) => {
                clearTimeout(t);
                res(b);
              }
            });
          });
        }
      });
    });

    ws.on('error', reject);
  });
}

describe.skipIf(!isIsolatedTestDb)(
  'Native WebSocket Integration & Lossless Replay (isolated krikbuzz_test schema)',
  () => {
    let server: http.Server;
    let wsBaseUrl = '';
    let prisma: import('@prisma/client').PrismaClient;
    let eventBus: InProcessMatchEventBus;
    let matchRepo: PrismaMatchRepository;
    let matchService: MatchService;
    let hub: MatchWebSocketHub;

    beforeAll(async () => {
      const { PrismaClient } = await import('@prisma/client');
      prisma = new PrismaClient({ datasources: { db: { url: testDbUrl } } });
      eventBus = new InProcessMatchEventBus();
      matchRepo = new PrismaMatchRepository(prisma);
      matchService = new MatchService({ matchRepository: matchRepo, eventPublisher: eventBus });
      server = http.createServer((_req, res) => {
        res.statusCode = 404;
        res.end();
      });

      hub = new MatchWebSocketHub({
        matchRepository: matchRepo,
        eventPublisher: eventBus,
        logger: createLogger('error'),
        allowedOrigins: ['http://localhost:5173'],
        heartbeatMs: 60_000,
        reconcileIntervalMs: 600,
        maxConnections: 100,
        maxConnectionsPerIp: 100
      });
      hub.attach(server);

      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
      const addr = server.address() as AddressInfo;
      wsBaseUrl = `ws://127.0.0.1:${addr.port}/ws`;
    });

    afterAll(async () => {
      await hub.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await prisma.$disconnect();
    });

    it('validates upgrade requests: rejects unknown match, invalid since, bad path, and disallowed Origin', async () => {
      expect(await expectUpgradeStatus(`${wsBaseUrl}?matchId=unknown&since=0`)).toBe(404);
      expect(await expectUpgradeStatus(`${wsBaseUrl}?matchId=demo&since=-1`)).toBe(400);
      expect(await expectUpgradeStatus(`${wsBaseUrl}?matchId=demo&since=abc`)).toBe(400);
      expect(await expectUpgradeStatus(`${wsBaseUrl}?matchId=demo&since=1.5`)).toBe(400);
      expect(await expectUpgradeStatus(`ws://127.0.0.1:${(server.address() as AddressInfo).port}/other?matchId=demo`)).toBe(404);
      expect(
        await expectUpgradeStatus(`${wsBaseUrl}?matchId=demo&since=0`, {
          Origin: 'https://evil.example.com'
        })
      ).toBe(403);
      expect(
        await expectUpgradeStatus(`${wsBaseUrl}?matchId=demo&since=0`, {
          Origin: 'http://localhost:5173'
        })
      ).toBe(101);
    });

    it('replays from since=0 (and omitted since), non-zero cursor, and empty replay when caught up', async () => {
      const cursorBefore = (await matchRepo.getMatchCursor('demo'))!.currentSeq;
      // Ensure at least 2 balls exist
      if (cursorBefore < 2) {
        await matchService.simulateOneDelivery('demo', { rand: () => 0.4 });
        await matchService.simulateOneDelivery('demo', { rand: () => 0.4 });
      }
      const latestSeq = (await matchRepo.getMatchCursor('demo'))!.currentSeq;

      const cAll = await connectClient(`${wsBaseUrl}?matchId=demo`); // since omitted -> 0
      await cAll.waitForReplayComplete();
      expect(cAll.balls.length).toBe(latestSeq);
      expect(cAll.balls[0]!.type).toBe('ball');
      expect(cAll.balls[0]!.seq).toBe(1);
      expect(cAll.balls[cAll.balls.length - 1]!.seq).toBe(latestSeq);
      for (let i = 1; i < cAll.balls.length; i++) {
        expect(cAll.balls[i]!.seq).toBe(cAll.balls[i - 1]!.seq + 1);
      }
      cAll.ws.close();

      const fromSeq = Math.max(0, latestSeq - 2);
      const cPartial = await connectClient(`${wsBaseUrl}?matchId=demo&since=${fromSeq}`);
      await cPartial.waitForReplayComplete();
      expect(cPartial.balls.map((b) => b.seq)).toEqual([fromSeq + 1, latestSeq]);
      expect(cPartial.balls.every((b) => b.isReplay === true)).toBe(true);
      cPartial.ws.close();

      const cCaughtUp = await connectClient(`${wsBaseUrl}?matchId=demo&since=${latestSeq}`);
      await cCaughtUp.waitForReplayComplete();
      expect(cCaughtUp.balls).toHaveLength(0);
      cCaughtUp.ws.close();
    }, 30_000);

    it('fans out live balls to multiple clients with zero dupes, rejects client writes, and never broadcasts rolled-back tx', async () => {
      const startSeq = (await matchRepo.getMatchCursor('demo'))!.currentSeq;
      const c1 = await connectClient(`${wsBaseUrl}?matchId=demo&since=${startSeq}`);
      const c2 = await connectClient(`${wsBaseUrl}?matchId=demo&since=${startSeq}`);
      await Promise.all([c1.waitForReplayComplete(), c2.waitForReplayComplete()]);

      // Client write attempt must return READ_ONLY_CHANNEL error without mutating DB.
      c1.ws.send(JSON.stringify({ type: 'score', runs: 999 }));
      await new Promise((r) => setTimeout(r, 100));
      expect(c1.messages.some((m) => m.type === 'error' && m.code === 'READ_ONLY_CHANNEL')).toBe(true);

      // Rolled-back transaction must NOT broadcast any event.
      await expect(
        matchService.simulateOneDelivery('demo', {
          rand: () => 0.84,
          beforeCommitHook: () => {
            throw new Error('rollback test');
          }
        })
      ).rejects.toThrow('rollback test');

      // Now commit 2 real balls.
      const r1 = await matchService.simulateOneDelivery('demo', { rand: () => 0.8 });
      const r2 = await matchService.simulateOneDelivery('demo', { rand: () => 0.4 });

      await Promise.all([
        c1.waitForSeq(r2.ball.seq),
        c2.waitForSeq(r2.ball.seq)
      ]);

      expect(c1.balls.map((b) => b.seq)).toEqual([r1.ball.seq, r2.ball.seq]);
      expect(c2.balls.map((b) => b.seq)).toEqual([r1.ball.seq, r2.ball.seq]);
      expect(c1.balls[0]!.isReplay).toBe(false);
      expect(c1.balls[0]!.scoreboard).toBeDefined();
      expect(c1.balls[0]!.descriptionSource).toBe('deterministic');
      expect(c1.balls[0]!.isAiGenerated).toBe(false);

      c1.ws.close();
      c2.ws.close();
    }, 60_000);

    it('replays missed balls on reconnect before live events and handles concurrent delivery during replay', async () => {
      const startSeq = (await matchRepo.getMatchCursor('demo'))!.currentSeq;

      // Simulate 2 balls while client is disconnected.
      const m1 = await matchService.simulateOneDelivery('demo', { rand: () => 0.4 });
      const m2 = await matchService.simulateOneDelivery('demo', { rand: () => 0.4 });

      // Connect while simultaneously committing a 3rd ball to stress replay-to-live transition.
      const [client, m3] = await Promise.all([
        connectClient(`${wsBaseUrl}?matchId=demo&since=${startSeq}`),
        matchService.simulateOneDelivery('demo', { rand: () => 0.8 })
      ]);

      await client.waitForSeq(m3.ball.seq);

      const m4 = await matchService.simulateOneDelivery('demo', { rand: () => 0.1 });
      await client.waitForSeq(m4.ball.seq);

      expect(client.balls.map((b) => b.seq)).toEqual([
        m1.ball.seq,
        m2.ball.seq,
        m3.ball.seq,
        m4.ball.seq
      ]);
      // Verify zero duplicates.
      expect(new Set(client.balls.map((b) => b.seq)).size).toBe(4);
      client.ws.close();
    }, 30_000);

    it('recovers out-of-order and dropped post-commit notifications via PostgreSQL reconciliation', async () => {
      const startSeq = (await matchRepo.getMatchCursor('demo'))!.currentSeq;
      const client = await connectClient(`${wsBaseUrl}?matchId=demo&since=${startSeq}`);
      await client.waitForReplayComplete();

      // Drop the in-process event notification for the NEXT committed delivery.
      hub.dropNextEventForTest = true;
      const dropped = await matchService.simulateOneDelivery('demo', { rand: () => 0.4 });

      // Commit the following ball normally (arrives out-of-order ahead of dropped ball).
      const next = await matchService.simulateOneDelivery('demo', { rand: () => 0.4 });

      // Client MUST receive BOTH in strict ascending order (dropped ball first, then next ball)!
      await client.waitForSeq(next.ball.seq, 10_000);

      expect(client.balls.map((b) => b.seq)).toEqual([dropped.ball.seq, next.ball.seq]);
      expect(new Set(client.balls.map((b) => b.seq)).size).toBe(2);

      // Re-inject a duplicate notification -> MUST be silently deduplicated.
      hub.publishBallMessage({
        ...client.balls[0]!,
        isReplay: false
      });
      await new Promise((r) => setTimeout(r, 150));
      expect(client.balls.length).toBe(2);

      client.ws.close();
    }, 30_000);

    it('terminates stale unresponsive clients via ping/pong heartbeat', async () => {
      const hbServer = http.createServer();
      const hbHub = new MatchWebSocketHub({
        matchRepository: matchRepo,
        eventPublisher: new InProcessMatchEventBus(),
        logger: createLogger('error'),
        allowedOrigins: [],
        heartbeatMs: 120,
        reconcileIntervalMs: 60_000
      });
      hbHub.attach(hbServer);
      await new Promise<void>((res) => hbServer.listen(0, '127.0.0.1', res));
      const port = (hbServer.address() as AddressInfo).port;

      const rawWs = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=999999`, {
        autoPong: false
      });
      const closed = new Promise<void>((res) => rawWs.on('close', () => res()));
      await closed;
      expect(hbHub.getStats().totalConnections).toBe(0);

      await hbHub.close();
      await new Promise<void>((res) => hbServer.close(() => res()));
    });
  }
);
