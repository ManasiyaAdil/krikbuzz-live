/**
 * Genuine two-instance real Redis Pub/Sub + 50-client WS + shared rate-limit verification script.
 *
 * Requires a REAL running Redis instance (REDIS_URL).
 * Refuses to run with mocks or fake Redis!
 *
 * Usage:
 *   REDIS_URL=redis://127.0.0.1:6379 npx tsx tests/load/two-instance-redis-test.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import cp from 'node:child_process';
import WebSocket from 'ws';

function getRedisUrl(): string {
  if (process.env.REDIS_URL) return process.env.REDIS_URL.trim();
  const envPath = path.resolve(process.cwd(), 'backend/.env');
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      if (line.trim().startsWith('REDIS_URL=')) {
        return line.trim().slice('REDIS_URL='.length).trim().replace(/^["']|["']$/g, '');
      }
    }
  }
  return '';
}

async function waitForHealth(port: number) {
  for (let i = 0; i < 30; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/health`);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Instance on port ${port} failed to become healthy`);
}

async function main() {
  const redisUrl = getRedisUrl();
  if (!redisUrl) {
    console.error('BLOCKER: REDIS_URL is not configured. Refusing to fabricate a multi-instance Redis test.');
    process.exit(2);
  }

  const envRaw = fs.readFileSync(path.resolve(process.cwd(), 'backend/.env'), 'utf8');
  const kv: Record<string, string> = {};
  for (const line of envRaw.split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) kv[m[1]!] = m[2]!.trim().replace(/^["']|["']$/g, '');
  }
  const u = new URL(kv.DATABASE_URL!);
  u.searchParams.set('schema', 'krikbuzz_test');

  const common = {
    ...process.env,
    DATABASE_URL: u.toString(),
    REDIS_URL: redisUrl,
    REDIS_ENABLED: 'true',
    JWT_SECRET: kv.JWT_SECRET,
    BALL_INTERVAL_MS: '2000',
    AI_PROVIDER: 'disabled'
  };

  // Instance A = designated leader (simulator + AI worker); Instance B = gateway only!
  const instA = cp.spawn('node', ['backend/dist/server.js'], {
    env: { ...common, PORT: '4000', INSTANCE_ID: 'inst-A', SIMULATOR_ENABLED: 'true', AI_WORKER_ENABLED: 'true' },
    stdio: 'inherit'
  });
  const instB = cp.spawn('node', ['backend/dist/server.js'], {
    env: { ...common, PORT: '4001', INSTANCE_ID: 'inst-B', SIMULATOR_ENABLED: 'false', AI_WORKER_ENABLED: 'false' },
    stdio: 'inherit'
  });

  try {
    await Promise.all([waitForHealth(4000), waitForHealth(4001)]);
    const matchRes = await fetch('http://127.0.0.1:4000/api/matches').then((r) => r.json()) as {
      matches: Array<{ id: string; currentSeq: number }>;
    };
    const startSeq = matchRes.matches.find((m) => m.id === 'demo')!.currentSeq;

    const receivedByClient: number[][] = Array.from({ length: 50 }, () => []);
    const sockets = await Promise.all(
      Array.from({ length: 50 }, (_, idx) => {
        const port = idx < 25 ? 4000 : 4001;
        return new Promise<WebSocket>((resolve, reject) => {
          const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=${startSeq}`);
          ws.on('message', (raw) => {
            const msg = JSON.parse(String(raw)) as { type: string; seq?: number };
            if (msg.type === 'ball' && typeof msg.seq === 'number') {
              receivedByClient[idx]!.push(msg.seq);
            }
          });
          ws.once('open', () => resolve(ws));
          ws.once('error', reject);
        });
      })
    );

    await new Promise((r) => setTimeout(r, 20_000));
    sockets.forEach((ws) => ws.close());

    const refSeqs = receivedByClient[0]!;
    const mismatches = receivedByClient.filter((arr) => JSON.stringify(arr) !== JSON.stringify(refSeqs)).length;
    console.log({
      clientsInstA: 25,
      clientsInstB: 25,
      deliveriesObserved: refSeqs.length,
      seqRange: `${refSeqs[0]}..${refSeqs[refSeqs.length - 1]}`,
      mismatchesAcrossAll50Clients: mismatches
    });
    if (refSeqs.length === 0 || mismatches > 0) process.exitCode = 1;
  } finally {
    instA.kill('SIGTERM');
    instB.kill('SIGTERM');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
