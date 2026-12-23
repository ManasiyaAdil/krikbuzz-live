import { describe, expect, it } from 'vitest';
import { InMemoryAiQuotaTracker } from '../../backend/src/ai/quota';
import { createLogger } from '../../backend/src/config/logger';
import { InProcessMatchEventBus } from '../../backend/src/cricket/events';
import {
  PushNotificationService,
  validatePushEndpoint
} from '../../backend/src/services/push.service';
import {
  REDIS_CHANNEL_PREFIX,
  RedisWsBroadcastTransport
} from '../../backend/src/ws/redis-transport';

describe('Web Push Endpoint SSRF Protection (Phase 8)', () => {
  it('accepts valid HTTPS push provider endpoints', () => {
    expect(validatePushEndpoint('https://fcm.googleapis.com/fcm/send/abc123').ok).toBe(true);
    expect(validatePushEndpoint('https://updates.push.services.mozilla.com/wpush/v2/xyz').ok).toBe(true);
  });

  it('rejects non-HTTPS, loopback, private RFC1918, link-local, metadata, IPv6 private, and credentialed URLs', async () => {
    const unsafe = [
      'http://fcm.googleapis.com/fcm/send/abc',
      'https://localhost/push',
      'https://127.0.0.1/push',
      'https://10.0.0.5/push',
      'https://172.16.0.9/push',
      'https://192.168.1.10/push',
      'https://169.254.169.254/latest/meta-data/',
      'https://[::1]/push',
      'https://user:pass@fcm.googleapis.com/send/abc',
      'not-a-url'
    ];
    for (const url of unsafe) {
      expect(validatePushEndpoint(url).ok).toBe(false);
    }

    // Regression: PushNotificationService.subscribe must throw AppError(400) so Express returns 400, NOT 500
    const bus = new InProcessMatchEventBus();
    const svc = new PushNotificationService({
      prisma: {} as unknown as import('@prisma/client').PrismaClient,
      eventPublisher: bus,
      logger: createLogger('error')
    });
    await expect(
      svc.subscribe({
        endpoint: 'http://127.0.0.1:4000/api/health',
        keys: { p256dh: 'dGVzdC1wMjU2ZGg=', auth: 'dGVzdC1hdXRo' }
      })
    ).rejects.toMatchObject({ statusCode: 400, code: 'INVALID_PUSH_ENDPOINT', name: 'AppError' });
  });
});

describe('PushNotificationService Behavior', () => {
  it('safely stays disabled without VAPID keys and ignores non-wicket deliveries', async () => {
    const bus = new InProcessMatchEventBus();
    const svc = new PushNotificationService({
      prisma: {} as unknown as import('@prisma/client').PrismaClient,
      eventPublisher: bus,
      logger: createLogger('error')
    });
    expect(svc.isConfigured()).toBe(false);
    expect(svc.getPublicKey()).toBeNull();

    const res = await svc.notifyWicket({
      type: 'ball_committed',
      id: 'b1',
      matchId: 'demo',
      matchCycleId: 'c1',
      cycleNumber: 1,
      inningsNumber: 1,
      seq: 1,
      overNumber: 1,
      ballInOver: 1,
      batterId: 'p1',
      batterName: 'Aarav',
      bowlerId: 'b1',
      bowlerName: 'Sahil',
      runsOffBat: 4,
      extraRuns: 0,
      totalRuns: 4,
      extraType: 'none',
      isLegal: true,
      isWicket: false,
      wicketType: null,
      dismissedPlayerId: null,
      inningsRuns: 4,
      inningsWickets: 0,
      inningsLegalBalls: 1,
      overs: '0.1',
      runRate: 24,
      description: 'Four',
      descriptionSource: 'deterministic',
      isAiGenerated: false,
      createdAt: new Date().toISOString(),
      committedAt: new Date().toISOString()
    });
    expect(res).toEqual({ sent: 0, removed: 0 });
  });
});

describe('RedisWsBroadcastTransport Unit Echo Suppression (not a substitute for real Redis test)', () => {
  it('suppresses own-instance echoes and forwards foreign-instance ball & non-ball events', async () => {
    let messageHandler: ((p: string, c: string, raw: string) => void) | null = null;
    const published: Array<{ channel: string; payload: string }> = [];

    const fakePub = {
      publish: async (channel: string, payload: string) => {
        published.push({ channel, payload });
        return 1;
      }
    } as unknown as import('ioredis').default;

    const fakeSub = {
      on: (_evt: string, fn: (p: string, c: string, raw: string) => void) => {
        messageHandler = fn;
      },
      psubscribe: async () => 1,
      punsubscribe: async () => 1
    } as unknown as import('ioredis').default;

    const transport = new RedisWsBroadcastTransport(fakePub, fakeSub, 'inst-A', createLogger('error'));
    await transport.init();

    const receivedBalls: number[] = [];
    const receivedNonBalls: string[] = [];
    transport.subscribeBall((b) => receivedBalls.push(b.seq));
    transport.subscribeNonBall((_m, e) => receivedNonBalls.push(e.type));

    // Echo from inst-A -> MUST be ignored
    messageHandler!(
      `${REDIS_CHANNEL_PREFIX}*`,
      `${REDIS_CHANNEL_PREFIX}demo`,
      JSON.stringify({ originInstanceId: 'inst-A', matchId: 'demo', event: { type: 'ball', seq: 1 } })
    );
    // Foreign ball from inst-B -> MUST be delivered
    messageHandler!(
      `${REDIS_CHANNEL_PREFIX}*`,
      `${REDIS_CHANNEL_PREFIX}demo`,
      JSON.stringify({ originInstanceId: 'inst-B', matchId: 'demo', event: { type: 'ball', seq: 2 } })
    );
    // Foreign non-ball chat from inst-B -> MUST be delivered
    messageHandler!(
      `${REDIS_CHANNEL_PREFIX}*`,
      `${REDIS_CHANNEL_PREFIX}demo`,
      JSON.stringify({
        originInstanceId: 'inst-B',
        matchId: 'demo',
        event: { type: 'chat', matchId: 'demo', message: { id: 'm1', userId: 'u1', name: 'Fan', text: 'Hi', createdAt: '' } }
      })
    );

    expect(receivedBalls).toEqual([2]);
    expect(receivedNonBalls).toEqual(['chat']);

    await transport.publishNonBall('demo', {
      type: 'commentary_updated',
      matchId: 'demo',
      ballSeq: 2,
      commentary: 'Nice hit',
      source: 'ai'
    });
    expect(published).toHaveLength(1);
    expect(published[0]!.channel).toBe(`${REDIS_CHANNEL_PREFIX}demo`);
    await transport.close();
  });
});

describe('AiQuotaTracker Daily Budget Enforcement', () => {
  it('enforces exact daily budget ceiling cleanly', async () => {
    const tracker = new InMemoryAiQuotaTracker();
    expect((await tracker.tryConsume('commentary', 2)).allowed).toBe(true);
    expect((await tracker.tryConsume('commentary', 2)).allowed).toBe(true);
    expect((await tracker.tryConsume('commentary', 2)).allowed).toBe(false);
    expect(await tracker.getUsage('commentary')).toBe(2);
  });
});
