import type { IncomingMessage, Server as HttpServer } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer } from 'ws';
import type { Logger } from '../config/logger';
import type { BallCommittedEvent, MatchEventPublisher } from '../cricket/events';
import type { BallDTO, PrismaMatchRepository } from '../repositories/match.repository';
import type { PredictionWindowInfo, RankedLeaderboardEntry } from '../predictions/rules';
import type { PublicChatMessageDTO } from '../repositories/chat.repository';
import type { InningsSummaryDTO } from '../services/summary.service';
import { parseUpgradeRequest, type WsBallMessage, type WsServerMessage } from './protocol';
import { InProcessWsBroadcastTransport, type WsBroadcastTransport } from './publisher';
import type { RedisWsBroadcastTransport } from './redis-transport';

export interface WsHubOptions {
  matchRepository: PrismaMatchRepository;
  eventPublisher: MatchEventPublisher;
  logger: Logger;
  allowedOrigins: readonly string[];
  transport?: WsBroadcastTransport;
  heartbeatMs?: number;
  reconcileIntervalMs?: number;
  maxConnections?: number;
  maxConnectionsPerIp?: number;
  maxBufferedBytes?: number;
  replayBatchSize?: number;
}

interface ClientSession {
  ws: WebSocket;
  matchId: string;
  ip: string;
  isAlive: boolean;
  state: 'replaying' | 'live' | 'closed';
  lastSentSeq: number;
  pendingBuffer: Map<number, WsBallMessage>;
  draining: boolean;
}

interface MatchRoom {
  matchId: string;
  clients: Set<ClientSession>;
  lastSeenSeq: number;
  lastEventAt: number;
  reconciling: boolean;
}

function rejectUpgrade(socket: Duplex, status: number, reason: string): void {
  const statusText =
    status === 400
      ? 'Bad Request'
      : status === 403
        ? 'Forbidden'
        : status === 404
          ? 'Not Found'
          : status === 429
            ? 'Too Many Requests'
            : status === 503
              ? 'Service Unavailable'
              : 'Error';
  const body = JSON.stringify({ error: reason });
  socket.write(
    `HTTP/1.1 ${status} ${statusText}\r\n` +
      `Content-Type: application/json\r\n` +
      `Content-Length: ${Buffer.byteLength(body)}\r\n` +
      `Connection: close\r\n\r\n` +
      body
  );
  socket.destroy();
}

function ballDtoToWsMessage(ball: BallDTO, isReplay: boolean): WsBallMessage {
  const now = new Date().toISOString();
  return {
    type: 'ball',
    seq: ball.seq,
    id: ball.id,
    matchId: ball.matchId,
    matchCycleId: ball.matchCycleId,
    cycleNumber: ball.cycleNumber,
    innings: ball.innings,
    over: ball.over,
    ballInOver: ball.ballInOver,
    batterId: ball.batterId,
    batterName: ball.batterName,
    bowlerId: ball.bowlerId,
    bowlerName: ball.bowlerName,
    runsOffBat: ball.runsOffBat,
    extraRuns: ball.extraRuns,
    runs: ball.runs,
    extraType: ball.extraType,
    isLegal: ball.isLegal,
    isWicket: ball.isWicket,
    wicketType: ball.wicketType,
    dismissedPlayerId: ball.dismissedPlayerId,
    description: ball.description,
    descriptionSource: ball.descriptionSource,
    isAiGenerated: ball.isAiGenerated,
    isReplay,
    createdAt: ball.createdAt,
    committedAt: ball.createdAt,
    broadcastAt: now
  };
}

function eventToWsMessage(event: BallCommittedEvent): WsBallMessage {
  return {
    type: 'ball',
    seq: event.seq,
    id: event.id,
    matchId: event.matchId,
    matchCycleId: event.matchCycleId,
    cycleNumber: event.cycleNumber,
    innings: event.inningsNumber,
    over: event.overNumber,
    ballInOver: event.ballInOver,
    batterId: event.batterId,
    batterName: event.batterName,
    bowlerId: event.bowlerId,
    bowlerName: event.bowlerName,
    runsOffBat: event.runsOffBat,
    extraRuns: event.extraRuns,
    runs: event.totalRuns,
    extraType: event.extraType,
    isLegal: event.isLegal,
    isWicket: event.isWicket,
    wicketType: event.wicketType,
    dismissedPlayerId: event.dismissedPlayerId,
    description: event.description,
    descriptionSource: event.descriptionSource,
    isAiGenerated: event.isAiGenerated,
    isReplay: false,
    createdAt: event.createdAt,
    committedAt: event.committedAt,
    broadcastAt: new Date().toISOString(),
    scoreboard: event.scoreboard
  };
}

/**
 * Native `ws` WebSocket hub supporting:
 * - Public match-specific rooms (/ws?matchId=demo&since=0)
 * - Race-safe lossless replay-to-live transition (register -> high-water mark -> bounded batch replay -> buffered merge/dedup -> gap reconcile -> live)
 * - Single JSON serialization per live delivery fan-out (zero per-client DB queries)
 * - Out-of-order and dropped-notification recovery via gap detection + lightweight room-level reconciliation
 * - Ping/pong heartbeat, stale client termination, slow-client backpressure cutoff, connection limits, and graceful shutdown
 */
export class MatchWebSocketHub {
  private readonly wss: WebSocketServer;
  private readonly transport: WsBroadcastTransport;
  private readonly rooms = new Map<string, MatchRoom>();
  private readonly connectionsByIp = new Map<string, number>();
  private readonly allowedOrigins: Set<string>;
  private readonly heartbeatMs: number;
  private readonly reconcileIntervalMs: number;
  private readonly maxConnections: number;
  private readonly maxConnectionsPerIp: number;
  private readonly maxBufferedBytes: number;
  private readonly replayBatchSize: number;

  private totalConnections = 0;
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private reconcileTimer: NodeJS.Timeout | null = null;
  private unsubscribeEventBus: (() => void) | null = null;
  private unsubscribeTransport: (() => void) | null = null;
  private unsubscribeNonBallTransport: (() => void) | null = null;
  private httpServer: HttpServer | null = null;
  private boundUpgradeHandler: ((req: IncomingMessage, socket: Duplex, head: Buffer) => void) | null =
    null;

  // Exposed strictly for deterministic testing of lost-notification recovery.
  public dropNextEventForTest = false;

  constructor(private readonly options: WsHubOptions) {
    this.wss = new WebSocketServer({
      noServer: true,
      maxPayload: 4096,
      perMessageDeflate: false // lower CPU & predictable latency for 50+ concurrent fan-out
    });
    this.transport = options.transport ?? new InProcessWsBroadcastTransport();
    this.allowedOrigins = new Set(options.allowedOrigins);
    this.heartbeatMs = options.heartbeatMs ?? 15_000;
    this.reconcileIntervalMs = options.reconcileIntervalMs ?? 4_000;
    this.maxConnections = options.maxConnections ?? 500;
    this.maxConnectionsPerIp = options.maxConnectionsPerIp ?? 100;
    this.maxBufferedBytes = options.maxBufferedBytes ?? 1024 * 1024;
    this.replayBatchSize = options.replayBatchSize ?? 200;
  }

  attach(server: HttpServer): void {
    if (this.httpServer) return;
    this.httpServer = server;

    this.boundUpgradeHandler = (req, socket, head) => {
      void this.handleUpgrade(req, socket, head);
    };
    server.on('upgrade', this.boundUpgradeHandler);

    const maybeRedis = this.transport as Partial<RedisWsBroadcastTransport>;
    const isRedis =
      typeof maybeRedis.publishNonBall === 'function' &&
      typeof maybeRedis.subscribeNonBall === 'function';

    this.unsubscribeEventBus = this.options.eventPublisher.subscribe((event) => {
      if (event.type !== 'ball_committed') return;
      if (this.dropNextEventForTest) {
        this.dropNextEventForTest = false;
        return;
      }
      const wsMsg = eventToWsMessage(event);
      if (isRedis) {
        // Fast-path local delivery + parallel cross-instance Redis fan-out (echo suppressed by originInstanceId).
        this.handleIncomingBall(wsMsg);
      }
      void this.transport.publishBall(wsMsg);
    });

    this.unsubscribeTransport = this.transport.subscribeBall((message) => {
      this.handleIncomingBall(message);
    });

    if (isRedis && maybeRedis.subscribeNonBall) {
      this.unsubscribeNonBallTransport = maybeRedis.subscribeNonBall((matchId, event) => {
        this.deliverNonBallLocally(matchId, event);
      });
    }

    this.heartbeatTimer = setInterval(() => this.runHeartbeat(), this.heartbeatMs);
    this.heartbeatTimer.unref?.();

    this.reconcileTimer = setInterval(() => {
      void this.reconcileActiveRooms();
    }, this.reconcileIntervalMs);
    this.reconcileTimer.unref?.();

    this.options.logger.info('WebSocket hub attached on /ws', {
      heartbeatMs: this.heartbeatMs,
      reconcileIntervalMs: this.reconcileIntervalMs,
      maxConnections: this.maxConnections,
      maxConnectionsPerIp: this.maxConnectionsPerIp,
      maxBufferedBytes: this.maxBufferedBytes
    });
  }

  /**
   * Public method enabling unit/integration tests to inject out-of-order or duplicate
   * broadcast notifications directly through the transport path.
   */
  publishBallMessage(message: WsBallMessage): void {
    void this.transport.publishBall(message);
  }

  /**
   * Broadcasts non-ball prediction window updates (no fake ball `seq`, no private user data).
   */
  publishPredictionWindow(window: PredictionWindowInfo): void {
    this.broadcastNonBall(window.matchId, {
      type: 'prediction_window',
      matchId: window.matchId,
      window,
      updatedAt: new Date().toISOString()
    });
  }

  /**
   * Broadcasts non-ball public leaderboard updates (no fake ball `seq`, no emails/private data).
   */
  publishLeaderboardUpdated(matchId: string, leaderboard: RankedLeaderboardEntry[]): void {
    this.broadcastNonBall(matchId, {
      type: 'leaderboard_updated',
      matchId,
      leaderboard,
      updatedAt: new Date().toISOString()
    });
  }

  /**
   * Broadcasts an approved, persisted fan chat message (no fake ball `seq`, no emails/private fields).
   */
  publishChatMessage(message: PublicChatMessageDTO): void {
    this.broadcastNonBall(message.matchId, {
      type: 'chat',
      matchId: message.matchId,
      message: {
        id: message.id,
        userId: message.userId,
        name: message.name,
        text: message.text,
        createdAt: message.createdAt
      }
    });
  }

  /**
   * Broadcasts validated async AI commentary linked via `ballSeq` (NO top-level `seq`).
   */
  publishCommentaryUpdated(payload: {
    matchId: string;
    ballSeq: number;
    commentary: string;
    source: 'ai' | 'fallback';
    model?: string | null;
  }): void {
    this.broadcastNonBall(payload.matchId, {
      type: 'commentary_updated',
      matchId: payload.matchId,
      ballSeq: payload.ballSeq,
      commentary: payload.commentary,
      source: payload.source,
      model: payload.model ?? null
    });
  }

  publishInningsSummary(matchId: string, summary: InningsSummaryDTO): void {
    this.broadcastNonBall(matchId, {
      type: 'innings_summary',
      matchId,
      summary
    });
  }

  private broadcastNonBall(
    matchId: string,
    payload: Exclude<WsServerMessage, WsBallMessage>
  ): void {
    this.deliverNonBallLocally(matchId, payload);
    const maybeRedis = this.transport as Partial<RedisWsBroadcastTransport>;
    if (typeof maybeRedis.publishNonBall === 'function') {
      void maybeRedis.publishNonBall(matchId, payload);
    }
  }

  private deliverNonBallLocally(matchId: string, payload: unknown): void {
    const room = this.rooms.get(matchId);
    if (!room || room.clients.size === 0) return;
    const serialized = JSON.stringify(payload);
    for (const session of Array.from(room.clients)) {
      if (this.isClosed(session)) continue;
      this.sendSerialized(session, serialized);
    }
  }

  getStats(): {
    totalConnections: number;
    rooms: Array<{ matchId: string; clients: number; replaying: number; live: number; lastSeenSeq: number }>;
  } {
    const rooms = Array.from(this.rooms.values()).map((room) => {
      let replaying = 0;
      let live = 0;
      for (const c of room.clients) {
        if (c.state === 'replaying') replaying += 1;
        else if (c.state === 'live') live += 1;
      }
      return {
        matchId: room.matchId,
        clients: room.clients.size,
        replaying,
        live,
        lastSeenSeq: room.lastSeenSeq
      };
    });
    return { totalConnections: this.totalConnections, rooms };
  }

  private getClientIp(req: IncomingMessage): string {
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string' && forwarded.trim().length > 0) {
      return forwarded.split(',')[0]!.trim();
    }
    return req.socket.remoteAddress || 'unknown';
  }

  private async handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer): Promise<void> {
    try {
      const origin = req.headers.origin;
      // Browser connections must match allowed CORS origins; non-browser clients (no Origin) are permitted.
      if (origin && !this.allowedOrigins.has(origin)) {
        rejectUpgrade(socket, 403, 'Origin not allowed');
        return;
      }

      const parsed = parseUpgradeRequest(req.url);
      if (!parsed.ok) {
        rejectUpgrade(socket, parsed.status, parsed.message);
        return;
      }

      if (this.totalConnections >= this.maxConnections) {
        rejectUpgrade(socket, 503, 'Server WebSocket capacity reached');
        return;
      }

      const ip = this.getClientIp(req);
      const ipCount = this.connectionsByIp.get(ip) ?? 0;
      if (ipCount >= this.maxConnectionsPerIp) {
        rejectUpgrade(socket, 429, 'Too many WebSocket connections from this IP');
        return;
      }

      // Reject unknown matches before upgrading.
      const cursor = await this.options.matchRepository.getMatchCursor(parsed.value.matchId);
      if (!cursor) {
        rejectUpgrade(socket, 404, `Match "${parsed.value.matchId}" not found`);
        return;
      }

      this.wss.handleUpgrade(req, socket, head, (ws) => {
        this.registerClient(ws, parsed.value.matchId, parsed.value.since, ip);
      });
    } catch (error) {
      this.options.logger.error('WebSocket upgrade failed', {
        errorName: error instanceof Error ? error.name : 'UnknownError'
      });
      rejectUpgrade(socket, 500, 'WebSocket upgrade failed');
    }
  }

  private getOrCreateRoom(matchId: string): MatchRoom {
    let room = this.rooms.get(matchId);
    if (!room) {
      room = {
        matchId,
        clients: new Set(),
        lastSeenSeq: 0,
        lastEventAt: 0,
        reconciling: false
      };
      this.rooms.set(matchId, room);
    }
    return room;
  }

  private registerClient(ws: WebSocket, matchId: string, since: number, ip: string): void {
    // 1. Register client in REPLAYING mode BEFORE querying PostgreSQL high-water mark
    //    so zero live events can slip past during the async DB query window.
    const room = this.getOrCreateRoom(matchId);
    const session: ClientSession = {
      ws,
      matchId,
      ip,
      isAlive: true,
      state: 'replaying',
      lastSentSeq: since,
      pendingBuffer: new Map(),
      draining: false
    };

    room.clients.add(session);
    this.totalConnections += 1;
    this.connectionsByIp.set(ip, (this.connectionsByIp.get(ip) ?? 0) + 1);

    ws.on('pong', () => {
      session.isAlive = true;
    });

    ws.on('message', () => {
      // Public match WebSocket stream is strictly read-only.
      // Ignore/reject client mutation attempts safely without exposing internals.
      this.safeSendJson(session, {
        type: 'error',
        code: 'READ_ONLY_CHANNEL',
        error: 'Public match WebSocket stream is read-only'
      });
    });

    const cleanup = () => this.removeClient(room, session);
    ws.on('close', cleanup);
    ws.on('error', (err) => {
      this.options.logger.debug('WebSocket client error', {
        matchId,
        errorName: err.name
      });
      cleanup();
    });

    // Kick off race-safe replay & buffer drain.
    void this.runReplayAndDrain(room, session);
  }

  private removeClient(room: MatchRoom, session: ClientSession): void {
    if (session.state === 'closed') return;
    session.state = 'closed';
    session.pendingBuffer.clear();

    if (room.clients.delete(session)) {
      this.totalConnections = Math.max(0, this.totalConnections - 1);
      const ipCount = this.connectionsByIp.get(session.ip) ?? 0;
      if (ipCount <= 1) {
        this.connectionsByIp.delete(session.ip);
      } else {
        this.connectionsByIp.set(session.ip, ipCount - 1);
      }
    }

    if (room.clients.size === 0) {
      this.rooms.delete(room.matchId);
    }
  }

  private sendSerialized(session: ClientSession, serialized: string): boolean {
    if (session.state === 'closed' || session.ws.readyState !== WebSocket.OPEN) {
      return false;
    }

    // Slow-client backpressure protection: close cleanly instead of dropping frames or exhausting RAM.
    if (session.ws.bufferedAmount > this.maxBufferedBytes) {
      this.options.logger.warn('Closing slow WebSocket client due to backpressure', {
        matchId: session.matchId,
        bufferedAmount: session.ws.bufferedAmount,
        maxBufferedBytes: this.maxBufferedBytes
      });
      session.ws.close(1013, 'Backpressure limit exceeded');
      const room = this.rooms.get(session.matchId);
      if (room) this.removeClient(room, session);
      return false;
    }

    try {
      session.ws.send(serialized);
      return true;
    } catch {
      const room = this.rooms.get(session.matchId);
      if (room) this.removeClient(room, session);
      return false;
    }
  }

  private safeSendJson(session: ClientSession, payload: unknown): boolean {
    return this.sendSerialized(session, JSON.stringify(payload));
  }

  private isClosed(session: ClientSession): boolean {
    return session.state === 'closed';
  }

  private async sendBallsFromDbRange(
    session: ClientSession,
    afterSeq: number,
    upToSeq: number
  ): Promise<number> {
    let cursor = afterSeq;
    let sentCount = 0;

    while (cursor < upToSeq && !this.isClosed(session)) {
      const batch = await this.options.matchRepository.getBallsRange(
        session.matchId,
        cursor,
        upToSeq,
        this.replayBatchSize
      );
      if (batch.length === 0) break;

      for (const ball of batch) {
        if (this.isClosed(session)) return sentCount;
        if (ball.seq <= session.lastSentSeq) continue;

        const msg = ballDtoToWsMessage(ball, true);
        const ok = this.safeSendJson(session, msg);
        if (!ok) return sentCount;
        session.lastSentSeq = ball.seq;
        sentCount += 1;
        cursor = ball.seq;
      }

      if (batch.length < this.replayBatchSize) break;
    }

    return sentCount;
  }

  private async runReplayAndDrain(room: MatchRoom, session: ClientSession): Promise<void> {
    if (session.draining || this.isClosed(session)) return;
    session.draining = true;
    let totalReplayed = 0;

    try {
      // 2. Capture committed high-water mark from PostgreSQL AFTER registering client.
      const cursorRow = await this.options.matchRepository.getMatchCursor(session.matchId);
      if (!cursorRow || this.isClosed(session)) return;

      const highWaterMark = cursorRow.currentSeq;
      if (highWaterMark > room.lastSeenSeq) {
        room.lastSeenSeq = highWaterMark;
      }

      // 3. Send historical replay (since, highWaterMark] in ascending order using bounded batches.
      if (session.lastSentSeq < highWaterMark) {
        totalReplayed += await this.sendBallsFromDbRange(session, session.lastSentSeq, highWaterMark);
      }

      // 4. Drain buffered live events in ascending sequence order, filling any sequence gaps from DB.
      while (!this.isClosed(session)) {
        if (session.pendingBuffer.size === 0) {
          // Final check against room's latest known sequence in case a notification arrived out-of-order.
          if (room.lastSeenSeq > session.lastSentSeq) {
            totalReplayed += await this.sendBallsFromDbRange(
              session,
              session.lastSentSeq,
              room.lastSeenSeq
            );
            continue;
          }
          // 5. Atomic synchronous transition to LIVE mode (single-threaded JS guarantees zero race).
          session.state = 'live';
          this.safeSendJson(session, {
            type: 'replay_complete',
            matchId: session.matchId,
            lastSeq: session.lastSentSeq,
            replayedCount: totalReplayed
          });
          break;
        }

        const sortedSeqs = Array.from(session.pendingBuffer.keys()).sort((a, b) => a - b);
        const nextBufferedSeq = sortedSeqs[0]!;
        const bufferedMsg = session.pendingBuffer.get(nextBufferedSeq)!;
        session.pendingBuffer.delete(nextBufferedSeq);

        if (nextBufferedSeq <= session.lastSentSeq) {
          // Duplicate event already delivered via replay or earlier drain.
          continue;
        }

        // Gap detected (out-of-order or missed notification) -> fetch missing balls from PostgreSQL first!
        if (nextBufferedSeq > session.lastSentSeq + 1) {
          totalReplayed += await this.sendBallsFromDbRange(
            session,
            session.lastSentSeq,
            nextBufferedSeq - 1
          );
          if (this.isClosed(session)) break;
          if (nextBufferedSeq <= session.lastSentSeq) continue;
        }

        const ok = this.safeSendJson(session, bufferedMsg);
        if (!ok) break;
        session.lastSentSeq = nextBufferedSeq;
      }
    } catch (error) {
      this.options.logger.error('WebSocket replay/drain error', {
        matchId: session.matchId,
        errorName: error instanceof Error ? error.name : 'UnknownError'
      });
      if (!this.isClosed(session)) {
        session.ws.close(1011, 'Replay recovery failed');
        this.removeClient(room, session);
      }
    } finally {
      session.draining = false;
    }
  }

  private handleIncomingBall(message: WsBallMessage): void {
    const room = this.rooms.get(message.matchId);
    if (!room || room.clients.size === 0) return;

    if (message.seq > room.lastSeenSeq) {
      room.lastSeenSeq = message.seq;
    }
    room.lastEventAt = Date.now();

    // Serialize ONCE per committed delivery across all live clients in the room.
    const broadcastMessage: WsBallMessage = {
      ...message,
      isReplay: false,
      broadcastAt: new Date().toISOString()
    };
    const serialized = JSON.stringify(broadcastMessage);

    for (const session of Array.from(room.clients)) {
      if (session.state === 'closed') continue;

      if (session.state === 'replaying') {
        // Deduplicate automatically by seq key while replay runs.
        if (broadcastMessage.seq > session.lastSentSeq && !session.pendingBuffer.has(broadcastMessage.seq)) {
          session.pendingBuffer.set(broadcastMessage.seq, broadcastMessage);
        }
        continue;
      }

      // Live mode: strict dedup + ascending seq guarantee.
      if (broadcastMessage.seq <= session.lastSentSeq) {
        continue;
      }

      if (broadcastMessage.seq === session.lastSentSeq + 1) {
        if (this.sendSerialized(session, serialized)) {
          session.lastSentSeq = broadcastMessage.seq;
        }
      } else {
        // Out-of-order or missed notification detected -> switch back to replay mode cleanly.
        session.state = 'replaying';
        session.pendingBuffer.set(broadcastMessage.seq, broadcastMessage);
        void this.runReplayAndDrain(room, session);
      }
    }
  }

  private async reconcileActiveRooms(): Promise<void> {
    for (const room of Array.from(this.rooms.values())) {
      if (room.reconciling || room.clients.size === 0) continue;
      // Skip DB cursor query when a live event arrived recently (< 3s) to eliminate unnecessary queries.
      if (room.lastEventAt > 0 && Date.now() - room.lastEventAt < 3_000) continue;
      room.reconciling = true;
      try {
        // Single lightweight cursor query per active room (NOT per client).
        const cursor = await this.options.matchRepository.getMatchCursor(room.matchId);
        if (!cursor) continue;

        if (cursor.currentSeq > room.lastSeenSeq) {
          const fromSeq = room.lastSeenSeq;
          const missing = await this.options.matchRepository.getBallsRange(
            room.matchId,
            fromSeq,
            cursor.currentSeq,
            this.replayBatchSize
          );
          for (const ball of missing) {
            this.handleIncomingBall(ballDtoToWsMessage(ball, false));
          }
          room.lastSeenSeq = Math.max(room.lastSeenSeq, cursor.currentSeq);
        }
      } catch (error) {
        this.options.logger.debug('Room reconciliation check failed', {
          matchId: room.matchId,
          errorName: error instanceof Error ? error.name : 'UnknownError'
        });
      } finally {
        room.reconciling = false;
      }
    }
  }

  private runHeartbeat(): void {
    for (const room of Array.from(this.rooms.values())) {
      for (const session of Array.from(room.clients)) {
        if (!session.isAlive) {
          this.options.logger.debug('Terminating stale WebSocket connection', {
            matchId: session.matchId
          });
          session.ws.terminate();
          this.removeClient(room, session);
          continue;
        }
        session.isAlive = false;
        try {
          session.ws.ping();
        } catch {
          session.ws.terminate();
          this.removeClient(room, session);
        }
      }
    }
  }

  async close(): Promise<void> {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.reconcileTimer) {
      clearInterval(this.reconcileTimer);
      this.reconcileTimer = null;
    }
    if (this.unsubscribeEventBus) {
      this.unsubscribeEventBus();
      this.unsubscribeEventBus = null;
    }
    if (this.unsubscribeTransport) {
      this.unsubscribeTransport();
      this.unsubscribeTransport = null;
    }
    if (this.unsubscribeNonBallTransport) {
      this.unsubscribeNonBallTransport();
      this.unsubscribeNonBallTransport = null;
    }
    if (this.httpServer && this.boundUpgradeHandler) {
      this.httpServer.off('upgrade', this.boundUpgradeHandler);
      this.boundUpgradeHandler = null;
      this.httpServer = null;
    }

    for (const room of Array.from(this.rooms.values())) {
      for (const session of Array.from(room.clients)) {
        try {
          session.ws.close(1001, 'Server shutting down');
        } catch {
          session.ws.terminate();
        }
        this.removeClient(room, session);
      }
    }

    await new Promise<void>((resolve) => {
      this.wss.close(() => resolve());
    });
    await this.transport.close();
    this.options.logger.info('WebSocket hub shut down cleanly');
  }
}
