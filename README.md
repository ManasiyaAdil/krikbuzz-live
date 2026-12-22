# Krikbuzz Live

A real-time simulated cricket match centre built for the **Full Stack Developer — Build** track.

> **Disclaimer:** Krikbuzz Live simulates fictional teams (**Deccan Volt** vs **Coastal Titans**) and fictional players. Simulated scores are clearly labeled and are not real international cricket results.

## Current Status: Phase 9 (Final Production Audit, Live Redis Verified & Single-Origin Production Build Ready)

Implemented and locally verified through Phase 9 (with **honest deployment status**):
- **Single-Origin Production Architecture:** Built `frontend/dist` served directly by Express (`backend/src/app.ts`) alongside REST `/api/*` and native `/ws` (`no-cache` on `sw.js` & `index.html`, `/api`/`/ws` excluded from SPA fallback, same-origin API/WSS default in browser prod builds).
- **Core Product (M1–M7):** Auth/RBAC, continuous simulated cricket (`id: "demo"`), native `ws` + lossless replay, atomic row-locked over predictions (`10/3/0`) & live leaderboard, live Gemini (`gemini-3.5-flash-lite`) chat moderation, micro-batched async commentary (`6/6` in 1 call, honest daily budget fallback), grounded `Ask the Match`, 3-highlight innings summaries (G2), real-data `MatchCharts`, responsive UI (`320px–1440px`), CI secret scan (`0` leaks across `161` tracked files).
- **Verified Multi-Instance Redis Scaling (G1 — Real Upstash Redis TLS):**
  - `RedisWsBroadcastTransport` (`ioredis`, TLS `rediss://`, separate pub/sub connections, echo suppression by `originInstanceId`, all 6 realtime event types)
  - `RedisSlidingWindowRateLimiter` (atomic Lua `ZSET` 5 msgs/10s shared across instances, fail-closed if Redis unreachable)
  - `RedisAiQuotaTracker` (atomic `INCR`/`EXPIRE` shared daily AI quota)
  - Explicit leader flags: `INSTANCE_ID`, `SIMULATOR_ENABLED`, `AI_WORKER_ENABLED`
  - **Live verified across 2 independent processes** (`inst-A` leader + `inst-B` gateway-only) on Upstash Redis TLS: `25+25=50` clients, `0` mismatches (`seq 1234..1245`), single simulator (`2125ms` avg), cross-instance reconnect replay contiguous, shared Lua `429` (`Retry-After: 9`).
- **Bonus Features Implemented:**
  - **Installable PWA:** `manifest.webmanifest`, original PNG icons (`192×192`, `512×512`, `maskable-512×512`), `sw.js` app-shell cache (excludes `/api/auth`, `/api/admin`, `/predictions`, `/chat`, `/ask`), genuine `InstallAppButton` (`beforeinstallprompt`)
  - **Offline Scorecard:** Public-only snapshot persistence (`offline-scorecard.ts`) with explicit stale timestamp banner (`not live`) & automatic reconnect catch-up
  - **Wicket Web Push:** Additive `PushSubscription` Prisma model, SSRF + DNS-rebinding guards (`resolveAndVerifyPushHost`), VAPID keys generated locally into gitignored `backend/.env`, `GET /api/push/vapid-public-key`, `POST /api/push/subscribe`, `DELETE /api/push/unsubscribe`, opt-in `WicketPushToggle` *(live background push delivery pending HTTPS deployment).*
  - **Voice Ask the Match:** Native Web Speech API (`en-IN` / `hi-IN`), Start/Stop mic toggle, editable transcript before submitting to `POST /api/matches/:id/ask`, optional `speechSynthesis` Listen button, graceful fallback when unsupported.

**Pending external steps:** GitHub remote creation & push, always-on Singapore Node.js host + Neon storage tier approval (`40 days @ 2s/ball` exceeds `512 MB` free tier), public HTTPS/WSS 50-client benchmark, live HTTPS Web Push / PWA install / mic checks. See [Submission Package](docs/SUBMISSION_READY.md) and [Final Requirements Audit](docs/FINAL_REQUIREMENTS_AUDIT.md).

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
- [Final Requirements Audit](docs/FINAL_REQUIREMENTS_AUDIT.md)
- [Operations Runbook](docs/OPERATIONS_RUNBOOK.md)
- [Submission Package](docs/SUBMISSION_READY.md)
- [Architecture](docs/ARCHITECTURE.md)
- [API & WebSocket Contract](docs/API_CONTRACT.md)
- [Implementation Plan](docs/IMPLEMENTATION_PLAN.md)
- [Decisions](docs/DECISIONS.md)
- [AI Usage](docs/AI_USAGE.md)
- [Bug Fix Log](docs/BUG_FIX_LOG.md)
- [Test Report](docs/TEST_REPORT.md)
- [Walkthrough Guide](docs/WALKTHROUGH_GUIDE.md)
- [Deployment](docs/DEPLOYMENT.md)
