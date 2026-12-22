import dns from 'node:dns/promises';
import net from 'node:net';
import webpush from 'web-push';
import type { PrismaClient } from '@prisma/client';
import type { Logger } from '../config/logger';
import type { BallCommittedEvent, MatchEventPublisher } from '../cricket/events';

const PRIVATE_HOSTNAME_RE =
  /^(localhost|.*\.localhost|.*\.local|metadata\.google\.internal|169\.254\.\d+\.\d+)$/i;

function isPrivateIpv4(host: string): boolean {
  const parts = host.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return false;
  const [a, b] = parts;
  if (a === 10 || a === 127 || a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b! >= 16 && b! <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b! >= 64 && b! <= 127) return true;
  return false;
}

/**
 * Strict SSRF protection for Web Push subscription endpoints:
 * - MUST use HTTPS (no http/file/gopher/etc.)
 * - Rejects localhost, *.local, metadata endpoints, and private/link-local/loopback IPs.
 */
export function validatePushEndpoint(endpoint: string): { ok: true } | { ok: false; reason: string } {
  let u: URL;
  try {
    u = new URL(endpoint);
  } catch {
    return { ok: false, reason: 'Invalid push endpoint URL' };
  }

  if (u.protocol !== 'https:') {
    return { ok: false, reason: 'Push endpoint must use HTTPS' };
  }
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (!host || PRIVATE_HOSTNAME_RE.test(host)) {
    return { ok: false, reason: 'Push endpoint host is not permitted' };
  }
  if (net.isIPv6(host)) {
    const hLower = host.toLowerCase();
    if (hLower === '::1' || hLower.startsWith('fe80:') || hLower.startsWith('fc') || hLower.startsWith('fd')) {
      return { ok: false, reason: 'Private IPv6 push endpoints are not permitted' };
    }
  }
  if (net.isIPv4(host) && isPrivateIpv4(host)) {
    return { ok: false, reason: 'Private IPv4 push endpoints are not permitted' };
  }
  if (u.username || u.password) {
    return { ok: false, reason: 'Push endpoint must not embed credentials' };
  }
  return { ok: true };
}

/**
 * Runtime DNS check preventing DNS-rebinding SSRF to private/loopback/metadata IPs.
 */
async function resolveAndVerifyPushHost(endpoint: string): Promise<boolean> {
  const check = validatePushEndpoint(endpoint);
  if (!check.ok) return false;
  const host = new URL(endpoint).hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host)) return true; // already validated above
  try {
    const records = await dns.lookup(host, { all: true });
    if (records.length === 0) return false;
    for (const r of records) {
      if (net.isIPv4(r.address) && isPrivateIpv4(r.address)) return false;
      if (net.isIPv6(r.address)) {
        const lower = r.address.toLowerCase();
        if (lower === '::1' || lower.startsWith('fe80:') || lower.startsWith('fc') || lower.startsWith('fd')) {
          return false;
        }
      }
    }
    return true;
  } catch {
    return false;
  }
}

export interface PushServiceOptions {
  prisma: PrismaClient;
  eventPublisher: MatchEventPublisher;
  logger: Logger;
  vapidPublicKey?: string;
  vapidPrivateKey?: string;
  vapidSubject?: string;
}

export interface PushSubscriptionInput {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  matchId?: string;
  userId?: string | null;
  userAgent?: string | null;
}

/**
 * Standards-based Web Push Notification service for committed WICKET events.
 * - Never delays live ball broadcasts (runs inside setImmediate).
 * - Deduplicates by `${matchId}:${seq}`.
 * - Cleans up expired (404 / 410) subscriptions automatically.
 * - Stores VAPID private key strictly server-side.
 */
export class PushNotificationService {
  private readonly configured: boolean;
  private readonly notifiedKeys = new Set<string>();
  private unsubscribe: (() => void) | null = null;

  constructor(private readonly opts: PushServiceOptions) {
    const pub = opts.vapidPublicKey?.trim();
    const priv = opts.vapidPrivateKey?.trim();
    if (pub && priv) {
      webpush.setVapidDetails(opts.vapidSubject || 'mailto:admin@krikbuzz-live.example', pub, priv);
      this.configured = true;
    } else {
      this.configured = false;
    }
  }

  isConfigured(): boolean {
    return this.configured;
  }

  getPublicKey(): string | null {
    return this.configured ? (this.opts.vapidPublicKey?.trim() ?? null) : null;
  }

  startLifecycleListener(): void {
    if (this.unsubscribe) return;
    this.unsubscribe = this.opts.eventPublisher.subscribe((event) => {
      if (event.type !== 'ball_committed' || !event.isWicket) return;
      setImmediate(() => {
        void this.notifyWicket(event);
      });
    });
  }

  stop(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
  }

  async subscribe(input: PushSubscriptionInput): Promise<{ id: string; matchId: string }> {
    const check = validatePushEndpoint(input.endpoint);
    if (!check.ok) {
      const err = new Error(check.reason) as Error & { statusCode: number; code: string };
      err.statusCode = 400;
      err.code = 'INVALID_PUSH_ENDPOINT';
      throw err;
    }
    const matchId = input.matchId || 'demo';
    const row = await this.opts.prisma.pushSubscription.upsert({
      where: { endpoint: input.endpoint },
      create: {
        endpoint: input.endpoint,
        p256dh: input.keys.p256dh,
        auth: input.keys.auth,
        matchId,
        userId: input.userId ?? null,
        userAgent: input.userAgent?.slice(0, 200) ?? null
      },
      update: {
        p256dh: input.keys.p256dh,
        auth: input.keys.auth,
        matchId,
        userId: input.userId ?? null,
        userAgent: input.userAgent?.slice(0, 200) ?? null
      },
      select: { id: true, matchId: true }
    });
    return row;
  }

  async unsubscribeByEndpoint(endpoint: string): Promise<boolean> {
    const res = await this.opts.prisma.pushSubscription.deleteMany({
      where: { endpoint }
    });
    return res.count > 0;
  }

  async notifyWicket(event: BallCommittedEvent): Promise<{ sent: number; removed: number }> {
    if (!this.configured || !event.isWicket) {
      return { sent: 0, removed: 0 };
    }

    const dedupeKey = `${event.matchId}:${event.seq}`;
    if (this.notifiedKeys.has(dedupeKey)) {
      return { sent: 0, removed: 0 };
    }
    this.notifiedKeys.add(dedupeKey);
    if (this.notifiedKeys.size > 500) {
      const first = this.notifiedKeys.values().next().value;
      if (first) this.notifiedKeys.delete(first);
    }

    try {
      const subs = await this.opts.prisma.pushSubscription.findMany({
        where: { matchId: event.matchId },
        take: 250
      });
      if (subs.length === 0) return { sent: 0, removed: 0 };

      const dismissal = event.wicketType ? event.wicketType.replace('_', ' ') : 'out';
      const payload = JSON.stringify({
        title: `Wicket! ${event.batterName} (${dismissal})`,
        body: `Score: ${event.inningsRuns}/${event.inningsWickets} (${event.overs} ov) · Bowled by ${event.bowlerName}`,
        url: '/#live-score',
        tag: `wicket-${event.matchId}-${event.seq}`,
        matchId: event.matchId,
        seq: event.seq
      });

      let sent = 0;
      let removed = 0;

      await Promise.allSettled(
        subs.map(async (sub) => {
          try {
            const safeDns = await resolveAndVerifyPushHost(sub.endpoint);
            if (!safeDns) {
              await this.opts.prisma.pushSubscription.deleteMany({ where: { id: sub.id } });
              removed += 1;
              return;
            }
            await webpush.sendNotification(
              {
                endpoint: sub.endpoint,
                keys: { p256dh: sub.p256dh, auth: sub.auth }
              },
              payload,
              { TTL: 120 }
            );
            sent += 1;
          } catch (err) {
            const statusCode =
              typeof err === 'object' && err !== null && 'statusCode' in err
                ? Number((err as { statusCode?: unknown }).statusCode)
                : 0;
            if (statusCode === 404 || statusCode === 410) {
              await this.opts.prisma.pushSubscription.deleteMany({ where: { id: sub.id } });
              removed += 1;
            }
          }
        })
      );

      this.opts.logger.info('wicket_push_dispatched', {
        matchId: event.matchId,
        seq: event.seq,
        sent,
        removed
      });
      return { sent, removed };
    } catch (error) {
      this.opts.logger.warn('wicket_push_failed', {
        matchId: event.matchId,
        seq: event.seq,
        errorName: error instanceof Error ? error.name : 'UnknownError'
      });
      return { sent: 0, removed: 0 };
    }
  }
}
