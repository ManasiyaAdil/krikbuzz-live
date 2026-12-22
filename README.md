# Krikbuzz Live

A real-time simulated cricket match centre built for the **Full Stack Developer — Build** track.

> **Disclaimer:** Krikbuzz Live simulates fictional teams (**Deccan Volt** vs **Coastal Titans**) and fictional players. Simulated scores are clearly labeled and are not real international cricket results.

## Current Status: Phase 8 (Redis Scaling Architecture, PWA, Offline Scorecard, Wicket Push & Voice AI)

Implemented through Phase 8 (with **honest infrastructure status**):
- **Single-instance verified core (`94/94` tests passing):** Auth/RBAC, continuous simulated cricket (`id: "demo"`), native `ws` + lossless replay, atomic predictions & leaderboard, live Gemini (`gemini-3.5-flash-lite`) moderation, micro-batched async commentary (`6/6` in 1 call), grounded `Ask the Match`, 3-highlight innings summaries, real-data `MatchCharts`, multi-viewport responsive UI (`320px–1440px`), CI secret scan (`0` leaks).
- **Redis Multi-Instance Scaling (Code Ready — Live Test Blocked Pending `REDIS_URL`):**
  - `RedisWsBroadcastTransport` (`ioredis`, TLS-capable, separate pub/sub connections, echo suppression by `originInstanceId`, all 6 realtime event types)
  - `RedisSlidingWindowRateLimiter` (atomic Lua `ZSET` 5 msgs/10s shared across instances, fail-closed if Redis unreachable)
  - `RedisAiQuotaTracker` (atomic `INCR`/`EXPIRE` shared daily AI quota)
  - Explicit leader flags: `INSTANCE_ID`, `SIMULATOR_ENABLED`, `AI_WORKER_ENABLED`
  - Ready-to-run verification script: `tests/load/two-instance-redis-test.ts` *(honestly unverified until a real `REDIS_URL` is configured).*
- **Bonus Features Implemented:**
  - **Installable PWA:** `manifest.webmanifest`, original PNG icons (`192×192`, `512×512`, `maskable-512×512`), `sw.js` app-shell cache (excludes `/api/auth`, `/api/admin`, `/predictions`, `/chat`, `/ask`), genuine `InstallAppButton` (`beforeinstallprompt`)
  - **Offline Scorecard:** Public-only snapshot persistence (`offline-scorecard.ts`) with explicit stale timestamp banner (`not live`) & automatic reconnect catch-up
  - **Wicket Web Push:** Additive `PushSubscription` Prisma model (deployed to `public` & `krikbuzz_test`), SSRF-safe HTTPS endpoint validator, `GET /api/push/vapid-public-key`, `POST /api/push/subscribe`, `DELETE /api/push/unsubscribe`, opt-in `WicketPushToggle` *(live background push delivery unverified until VAPID keys + HTTPS origin are configured).*
  - **Voice Ask the Match:** Native Web Speech API (`en-IN` / `hi-IN`), Start/Stop mic toggle, editable transcript before submitting to `POST /api/matches/:id/ask`, optional `speechSynthesis` Listen button, graceful fallback when unsupported.

**Next step:** Phase 9 — final production audit, live Redis + HTTPS deployment verification, public WSS 50-client benchmark, and GitHub push.

## Quick Start (Local)
```powershell
Copy-Item .env.example backend\.env   # Fill DATABASE_URL & 32+ char JWT_SECRET
npm install
npm run db:generate
npm run db:deploy
npm run db:seed
npm run dev:backend                   # API + simulator + predictions + native /ws hub
npm run dev:frontend                  # Vite dev server at http://localhost:5173
```

## Documentation
- [Architecture](docs/ARCHITECTURE.md)
- [API & WebSocket Contract](docs/API_CONTRACT.md)
- [Implementation Plan](docs/IMPLEMENTATION_PLAN.md)
- [Decisions](docs/DECISIONS.md)
- [AI Usage](docs/AI_USAGE.md)
- [Bug Fix Log](docs/BUG_FIX_LOG.md)
- [Test Report](docs/TEST_REPORT.md)
- [Walkthrough Guide](docs/WALKTHROUGH_GUIDE.md)
- [Deployment](docs/DEPLOYMENT.md)
