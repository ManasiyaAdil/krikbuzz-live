import http from 'node:http';
import type { AddressInfo } from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import WebSocket from 'ws';
import { PrismaClient } from '@prisma/client';
import { createLogger } from '../../backend/src/config/logger';
import { InProcessMatchEventBus } from '../../backend/src/cricket/events';
import { MatchSimulatorScheduler } from '../../backend/src/cricket/simulator';
import { InMemorySlidingWindowRateLimiter } from '../../backend/src/chat/rate-limiter';
import { PrismaChatRepository } from '../../backend/src/repositories/chat.repository';
import { PrismaMatchRepository } from '../../backend/src/repositories/match.repository';
import { PrismaPredictionRepository } from '../../backend/src/repositories/prediction.repository';
import { ChatService } from '../../backend/src/services/chat.service';
import { CommentaryService } from '../../backend/src/services/commentary.service';
import { MatchService } from '../../backend/src/services/match.service';
import { PredictionService } from '../../backend/src/services/prediction.service';
import { MatchWebSocketHub } from '../../backend/src/ws/hub';
import type { WsBallMessage, WsServerMessage } from '../../backend/src/ws/protocol';

/**
 * Reproducible 50-client native WebSocket fan-out, baseline, reconnect & slow-AI chat load test.
 * Runs strictly against an isolated test schema (krikbuzz_test) — NEVER production public schema!
 *
 * Usage:
 *   npm run load:ws
 *   npm run load:ws -- --clients=50 --duration=60 --no-reconnect
 *   npm run load:ws -- --clients=50 --duration=60 --no-reconnect --chat-slow-ms=1500
 */
function parseArgs() {
  const args = process.argv.slice(2);
  let clients = 50;
  let durationSec = 60;
  let intervalMs = 2000;
  let noReconnect = false;
  let chatSlowMs = 0;
  for (const arg of args) {
    if (arg.startsWith('--clients=')) clients = Math.max(1, Number(arg.split('=')[1]));
    if (arg.startsWith('--duration=')) durationSec = Math.max(10, Number(arg.split('=')[1]));
    if (arg.startsWith('--interval=')) intervalMs = Math.max(1000, Number(arg.split('=')[1]));
    if (arg === '--no-reconnect') noReconnect = true;
    if (arg.startsWith('--chat-slow-ms=')) chatSlowMs = Math.max(0, Number(arg.split('=')[1]));
  }
  return { clients, durationSec, intervalMs, noReconnect, chatSlowMs };
}

function loadTestDatabaseUrl(): string {
  if (process.env.TEST_DATABASE_URL && !process.env.TEST_DATABASE_URL.includes('schema=public')) {
    return process.env.TEST_DATABASE_URL;
  }
  const candidates = [
    path.resolve(__dirname, '../../backend/.env'),
    path.resolve(process.cwd(), 'backend/.env'),
    path.resolve(process.cwd(), '.env')
  ];
  const envPath = candidates.find((p) => fs.existsSync(p));
  if (!envPath) {
    throw new Error('Missing backend/.env or TEST_DATABASE_URL');
  }
  const raw = fs.readFileSync(envPath, 'utf8');
  let baseUrl = '';
  for (const line of raw.split(/\r?\n/)) {
    const t = line.trim();
    if (t.startsWith('DATABASE_URL=')) {
      baseUrl = t.slice('DATABASE_URL='.length).trim().replace(/^["']|["']$/g, '');
      break;
    }
  }
  if (!baseUrl) throw new Error('DATABASE_URL not found in backend/.env');
  const u = new URL(baseUrl);
  u.searchParams.set('schema', 'krikbuzz_test');
  return u.toString();
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx]!;
}

interface TrackedClient {
  id: number;
  ws: WebSocket;
  lastSeq: number;
  liveSeqs: number[];
  liveSeen: Set<number>;
  allSeen: Set<number>;
  duplicates: number;
  outOfOrder: number;
  unexpectedDisconnects: number;
  commitLatenciesMs: number[];
  fanoutLatenciesMs: number[];
  errors: number;
  disconnectedForReconnectTest: boolean;
  reconnectReplayOrdered: boolean | null;
}

async function main() {
  const { clients: numClients, durationSec, intervalMs, noReconnect, chatSlowMs } = parseArgs();
  const testDbUrl = loadTestDatabaseUrl();
  console.log(`=== Krikbuzz Live 50-Client Native WS Load Test ===`);
  console.log({
    numClients,
    durationSec,
    intervalMs,
    mode: noReconnect ? 'steady-baseline' : 'with-reconnect-subset',
    chatSlowMs,
    schema: 'krikbuzz_test (isolated)'
  });

  const prisma = new PrismaClient({ datasources: { db: { url: testDbUrl } } });
  const logger = createLogger('warn');
  const eventBus = new InProcessMatchEventBus();
  const matchRepo = new PrismaMatchRepository(prisma);
  const matchService = new MatchService({ matchRepository: matchRepo, eventPublisher: eventBus });
  const predRepo = new PrismaPredictionRepository(prisma);
  const chatRepo = new PrismaChatRepository(prisma);

  const server = http.createServer((_req, res) => {
    res.statusCode = 404;
    res.end();
  });

  const hub = new MatchWebSocketHub({
    matchRepository: matchRepo,
    eventPublisher: eventBus,
    logger,
    allowedOrigins: [],
    heartbeatMs: 15_000,
    reconcileIntervalMs: 10_000,
    maxConnections: Math.max(200, numClients * 2),
    maxConnectionsPerIp: Math.max(200, numClients * 2)
  });
  hub.attach(server);

  // Wire prediction settlement + WS leaderboard updates so load test reflects full Phase 4+5 path.
  const predService = new PredictionService(predRepo, eventBus, hub, logger);
  void predService;

  // Optional slow-AI mock chat workload (proves slow moderation never blocks ball fan-out!)
  let chatTestUserId: string | null = null;
  const chatMessageIds: string[] = [];
  const chatLatenciesMs: number[] = [];
  const moderationLatenciesMs: number[] = [];
  const chatTimers: NodeJS.Timeout[] = [];
  let chatSent = 0;
  let chatBroadcastReceived = 0;
  const chatService =
    chatSlowMs > 0
      ? new ChatService({
          chatRepository: chatRepo,
          rateLimiter: new InMemorySlidingWindowRateLimiter(100, 10_000),
          aiProvider: {
            providerName: 'mock-slow',
            modelName: 'mock-slow',
            isConfigured: () => true,
            generateBallCommentary: async () => ({ commentary: 'mock ball', source: 'mock' }),
            classifyMatchQuestion: async () => ({ intent: 'unsupported', source: 'mock' }),
            generateInningsSummary: async () => ({ highlights: ['a', 'b', 'c'], source: 'mock' }),
            moderateChatMessage: async () => {
              const t0 = Date.now();
              await new Promise((r) => setTimeout(r, chatSlowMs));
              moderationLatenciesMs.push(Date.now() - t0);
              return { allowed: true, category: 'safe', reason: 'Slow mock ok', source: 'mock' };
            }
          },
          realtimePublisher: hub,
          logger
        })
      : null;

  const commentaryService =
    chatSlowMs > 0
      ? new CommentaryService({
          prisma,
          aiProvider: {
            providerName: 'mock-slow',
            modelName: 'mock-slow',
            isConfigured: () => true,
            moderateChatMessage: async () => ({ allowed: true, category: 'safe', reason: 'ok', source: 'mock' }),
            classifyMatchQuestion: async () => ({ intent: 'unsupported', source: 'mock' }),
            generateInningsSummary: async () => ({ highlights: ['a', 'b', 'c'], source: 'mock' }),
            generateBallCommentary: async (f) => {
              await new Promise((r) => setTimeout(r, chatSlowMs));
              return { commentary: `${f.bowlerName} bowls to ${f.batterName}, ${f.totalRuns} runs.`, source: 'mock' as const, model: 'mock-slow' };
            }
          },
          eventPublisher: eventBus,
          realtimePublisher: hub,
          logger,
          maxConcurrent: 2,
          maxQueueSize: 40,
          dailyBudget: 100
        })
      : null;
  commentaryService?.startLifecycleListener();

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  const wsBase = `ws://127.0.0.1:${port}/ws`;

  const startCursor = (await matchRepo.getMatchCursor('demo'))!.currentSeq;
  const committedSeqs: number[] = [];
  const commitTimestamps: number[] = [];

  eventBus.subscribe((evt) => {
    if (evt.type === 'ball_committed') {
      committedSeqs.push(evt.seq);
      commitTimestamps.push(Date.now());
    }
  });

  const attachHandlers = (c: TrackedClient, ws: WebSocket) => {
    c.ws = ws;
    ws.on('message', (raw) => {
      const receivedAt = Date.now();
      let msg: WsServerMessage;
      try {
        msg = JSON.parse(String(raw)) as WsServerMessage;
      } catch {
        c.errors += 1;
        return;
      }
      if (msg.type === 'chat') {
        chatBroadcastReceived += 1;
        const createdMs = Date.parse(msg.message.createdAt);
        if (!Number.isNaN(createdMs)) chatLatenciesMs.push(Math.max(0, receivedAt - createdMs));
        return;
      }
      if (msg.type !== 'ball') return;

      const ball = msg as WsBallMessage;
      if (c.allSeen.has(ball.seq)) {
        c.duplicates += 1;
      } else {
        c.allSeen.add(ball.seq);
      }

      if (ball.seq <= c.lastSeq) {
        c.outOfOrder += 1;
      } else {
        c.lastSeq = ball.seq;
      }

      // Measure ONLY fresh live fan-out deliveries (exclude historical replays!).
      if (!ball.isReplay && ball.seq > startCursor) {
        if (!c.liveSeen.has(ball.seq)) {
          c.liveSeen.add(ball.seq);
          c.liveSeqs.push(ball.seq);
          const commitMs = Date.parse(ball.committedAt);
          const broadcastMs = Date.parse(ball.broadcastAt);
          if (!Number.isNaN(commitMs)) c.commitLatenciesMs.push(Math.max(0, receivedAt - commitMs));
          if (!Number.isNaN(broadcastMs)) c.fanoutLatenciesMs.push(Math.max(0, receivedAt - broadcastMs));
        }
      }
    });
    ws.on('error', () => {
      c.errors += 1;
    });
    ws.on('close', () => {
      if (!c.disconnectedForReconnectTest && !shuttingDown) {
        c.unexpectedDisconnects += 1;
      }
    });
  };

  let shuttingDown = false;
  const clients: TrackedClient[] = [];

  // Connect all clients at current high-water mark so they only measure fresh live deliveries.
  await Promise.all(
    Array.from({ length: numClients }, (_, i) => {
      return new Promise<void>((resolve, reject) => {
        const ws = new WebSocket(`${wsBase}?matchId=demo&since=${startCursor}`);
        const tracked: TrackedClient = {
          id: i,
          ws,
          lastSeq: startCursor,
          liveSeqs: [],
          liveSeen: new Set(),
          allSeen: new Set(),
          duplicates: 0,
          outOfOrder: 0,
          unexpectedDisconnects: 0,
          commitLatenciesMs: [],
          fanoutLatenciesMs: [],
          errors: 0,
          disconnectedForReconnectTest: false,
          reconnectReplayOrdered: null
        };
        clients.push(tracked);
        attachHandlers(tracked, ws);
        ws.once('open', () => resolve());
        ws.once('error', reject);
      });
    })
  );

  const statsAfterConnect = hub.getStats();
  console.log(`Connected ${statsAfterConnect.totalConnections} simultaneous native ws clients.`);

  const simulator = new MatchSimulatorScheduler({
    matchId: 'demo',
    intervalMs,
    matchService,
    logger
  });
  simulator.start();

  // Kick off optional slow-AI chat submissions concurrently during the live run.
  if (chatService && chatSlowMs > 0) {
    const tempUser = await prisma.user.create({
      data: {
        email: `load-chat-${Date.now()}@example.com`,
        name: 'Load Test Fan',
        passwordHash: 'not-used-in-direct-service-call',
        role: 'fan'
      }
    });
    chatTestUserId = tempUser.id;
    const chatCount = Math.max(3, Math.min(8, Math.floor(durationSec / 6)));
    for (let i = 0; i < chatCount; i++) {
      const timer = setTimeout(() => {
        if (shuttingDown) return;
        chatService
          .submitMessage({
            matchId: 'demo',
            userId: tempUser.id,
            text: `Live slow-AI load cheer #${i + 1}`
          })
          .then((saved) => {
            chatSent += 1;
            chatMessageIds.push(saved.id);
          })
          .catch(() => {});
      }, 2000 + i * 4000);
      chatTimers.push(timer);
    }
  }

  let reconnectSubset: TrackedClient[] = [];
  if (noReconnect) {
    await new Promise((r) => setTimeout(r, durationSec * 1000));
  } else {
    // Mid-run reconnect recovery test on 10 clients (disconnect, let ~4 deliveries pass, reconnect with exact cursor).
    reconnectSubset = clients.slice(0, Math.min(10, Math.floor(numClients / 5)));
    const reconnectAtMs = Math.max(5000, Math.floor((durationSec * 1000) / 2));
    const reconnectWindowMs = Math.min(10_000, Math.max(6000, intervalMs * 4));

    await new Promise((r) => setTimeout(r, reconnectAtMs));

    const seqAtDisconnect = new Map<number, number>();
    for (const c of reconnectSubset) {
      c.disconnectedForReconnectTest = true;
      seqAtDisconnect.set(c.id, c.lastSeq);
      c.ws.close();
    }
    console.log(`Disconnected ${reconnectSubset.length} clients for reconnect-replay check...`);

    await new Promise((r) => setTimeout(r, reconnectWindowMs));

    // Reconnect subset with exact last processed seq and verify every missed ball replays before live events.
    await Promise.all(
      reconnectSubset.map((c) => {
        const since = seqAtDisconnect.get(c.id) ?? startCursor;
        return new Promise<void>((resolve, reject) => {
          const ws = new WebSocket(`${wsBase}?matchId=demo&since=${since}`);
          const replaySeqs: number[] = [];
          const postReplayLiveSeqs: number[] = [];
          let replayFinished = false;
          ws.on('message', (raw) => {
            const msg = JSON.parse(String(raw)) as WsServerMessage;
            if (msg.type === 'replay_complete') {
              replayFinished = true;
              c.reconnectReplayOrdered = replaySeqs.every((s, idx) => idx === 0 || s === replaySeqs[idx - 1]! + 1);
            } else if (msg.type === 'ball') {
              if (!replayFinished) replaySeqs.push(msg.seq);
              else postReplayLiveSeqs.push(msg.seq);
            }
          });
          c.disconnectedForReconnectTest = false;
          attachHandlers(c, ws);
          ws.once('open', () => resolve());
          ws.once('error', reject);
        });
      })
    );

    const remainingMs = Math.max(5000, durationSec * 1000 - reconnectAtMs - reconnectWindowMs);
    await new Promise((r) => setTimeout(r, remainingMs));
  }

  // Stop simulator & clear chat timers; wait briefly for final delivery fan-out to arrive.
  shuttingDown = true;
  commentaryService?.stop();
  for (const t of chatTimers) clearTimeout(t);
  await simulator.stop();
  await new Promise((r) => setTimeout(r, chatSlowMs > 0 ? chatSlowMs + 1000 : 1500));

  const endCursor = committedSeqs.length ? committedSeqs[committedSeqs.length - 1]! : startCursor;
  const expectedDeliveries = committedSeqs.length;

  // Steady-state (never-disconnected) clients measure pure continuous live fan-out accurately.
  const steadyClients = clients.filter((c) => c.reconnectReplayOrdered === null);
  const steadyExpectedFanout = steadyClients.length * expectedDeliveries;
  let steadyReceived = 0;
  let steadyMissing = 0;
  let totalDuplicates = 0;
  let totalOutOfOrder = 0;
  let totalErrors = 0;
  let totalUnexpectedDisconnects = 0;
  const allCommitLat: number[] = [];
  const allFanoutLat: number[] = [];

  for (const c of clients) {
    totalDuplicates += c.duplicates;
    totalOutOfOrder += c.outOfOrder;
    totalErrors += c.errors;
    totalUnexpectedDisconnects += c.unexpectedDisconnects;
    allCommitLat.push(...c.commitLatenciesMs);
    allFanoutLat.push(...c.fanoutLatenciesMs);
  }
  for (const c of steadyClients) {
    steadyReceived += c.liveSeen.size;
    for (const seq of committedSeqs) {
      if (!c.liveSeen.has(seq)) steadyMissing += 1;
    }
  }

  // Reconnect subset: confirm every client ended up with EVERY committed seq in [startCursor+1 .. endCursor]
  let reconnectMissing = 0;
  let reconnectOrderedPass = 0;
  for (const c of reconnectSubset) {
    if (c.reconnectReplayOrdered) reconnectOrderedPass += 1;
    for (const seq of committedSeqs) {
      if (!c.allSeen.has(seq)) reconnectMissing += 1;
    }
  }

  const commitSorted = [...allCommitLat].sort((a, b) => a - b);
  const fanoutSorted = [...allFanoutLat].sort((a, b) => a - b);

  const commitIntervals: number[] = [];
  for (let i = 1; i < commitTimestamps.length; i++) {
    commitIntervals.push(commitTimestamps[i]! - commitTimestamps[i - 1]!);
  }

  const report = {
    connectedClients: numClients,
    steadyClients: steadyClients.length,
    reconnectedClients: reconnectSubset.length,
    seqRange: `${startCursor + 1}..${endCursor}`,
    expectedDeliveries,
    steadyExpectedFanout,
    steadyReceived,
    steadyMissing,
    reconnectMissing,
    reconnectOrderedPass: `${reconnectOrderedPass}/${reconnectSubset.length}`,
    totalDuplicates,
    totalOutOfOrder,
    totalErrors,
    totalUnexpectedDisconnects,
    commitToClientLatencyMs: {
      samples: commitSorted.length,
      min: commitSorted[0] ?? 0,
      avg: commitSorted.length ? Number((commitSorted.reduce((a, b) => a + b, 0) / commitSorted.length).toFixed(1)) : 0,
      p50: percentile(commitSorted, 50),
      p95: percentile(commitSorted, 95),
      p99: percentile(commitSorted, 99),
      max: commitSorted[commitSorted.length - 1] ?? 0,
      over1000ms: commitSorted.filter((x) => x > 1000).length
    },
    wsFanoutLatencyMs: {
      samples: fanoutSorted.length,
      min: fanoutSorted[0] ?? 0,
      avg: fanoutSorted.length ? Number((fanoutSorted.reduce((a, b) => a + b, 0) / fanoutSorted.length).toFixed(1)) : 0,
      p50: percentile(fanoutSorted, 50),
      p95: percentile(fanoutSorted, 95),
      p99: percentile(fanoutSorted, 99),
      max: fanoutSorted[fanoutSorted.length - 1] ?? 0,
      over1000ms: fanoutSorted.filter((x) => x > 1000).length
    },
    simulatorIntervalsMs: {
      min: commitIntervals.length ? Math.min(...commitIntervals) : 0,
      avg: commitIntervals.length ? Math.round(commitIntervals.reduce((a, b) => a + b, 0) / commitIntervals.length) : 0,
      max: commitIntervals.length ? Math.max(...commitIntervals) : 0,
      over3000ms: commitIntervals.filter((x) => x > 3000).length
    },
    chatWorkload:
      chatSlowMs > 0
        ? {
            injectedModerationDelayMs: chatSlowMs,
            chatSent,
            expectedChatFanout: chatSent * numClients,
            chatBroadcastReceived,
            moderationAvgMs: moderationLatenciesMs.length
              ? Math.round(moderationLatenciesMs.reduce((a, b) => a + b, 0) / moderationLatenciesMs.length)
              : 0,
            chatDeliveryAvgMs: chatLatenciesMs.length
              ? Math.round(chatLatenciesMs.reduce((a, b) => a + b, 0) / chatLatenciesMs.length)
              : 0,
            commentaryMetrics: commentaryService?.getMetrics() ?? null
          }
        : null
  };

  console.log('=== LOAD TEST RESULTS ===');
  console.log(JSON.stringify(report, null, 2));

  // Clean up any synthetic chat load test user/messages from krikbuzz_test
  if (chatMessageIds.length > 0) {
    await prisma.chatMessage.deleteMany({ where: { id: { in: chatMessageIds } } });
  }
  if (chatTestUserId) {
    await prisma.chatMessage.deleteMany({ where: { userId: chatTestUserId } });
    await prisma.user.deleteMany({ where: { id: chatTestUserId } });
  }

  for (const c of clients) {
    try { c.ws.close(); } catch {}
  }
  await hub.close();
  await new Promise<void>((res) => server.close(() => res()));
  await prisma.$disconnect();

  if (steadyMissing > 0 || reconnectMissing > 0 || totalDuplicates > 0 || totalOutOfOrder > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('Load test failed:', err);
  process.exit(1);
});
