# Krikbuzz Live

A real-time simulated cricket match centre built for the **Full Stack Developer — Build** track.

> **Disclaimer:** Krikbuzz Live simulates fictional teams (**Deccan Volt** vs **Coastal Titans**) and fictional players. Simulated scores are clearly labeled and are not real international cricket results.

## Current Status: Phase 3 (Native WebSocket, Lossless Reconnect Replay & 50-Client Performance)

Implemented through Phase 3:
- **Phase 1:** Express + strict TypeScript, PostgreSQL 18.7 (Neon) + Prisma 6.19.3, bcrypt/JWT auth, backend RBAC, Helmet, CORS, rate limit, Zod validation, CI workflow
- **Phase 2:** Pure cricket rules/stats/events engine, always-live simulated 5-over match (`id: "demo"`), row-locked `SELECT ... FOR UPDATE` transactions, looping `MatchCycle`s, `GET /api/matches`, `GET /api/matches/:id/balls?since=0`, `GET /api/matches/:id/scorecard`, admin-only `POST /api/matches/:id/simulate`
- **Phase 3:**
  - Native `ws` WebSocket gateway at **`/ws?matchId=demo&since=0`** (no Socket.IO)
  - Canonical top-level `{"type":"ball","seq":<int>,...}` payload shared by replay and live fan-out
  - Race-safe lossless replay-to-live transition (register before high-water mark → bounded batch DB fetch → buffer/merge/dedup → gap reconciliation → atomic live flip)
  - Single JSON serialization per live delivery (fast-path post-commit publish before extra summary SELECT)
  - Ping/pong heartbeat, stale client termination, slow-client backpressure cutoff (`1013`), Origin check, connection limits, graceful shutdown
  - Frontend `useMatchWebSocket` hook replacing regular HTTP polling with real WebSocket push, dedup, gap catch-up, jittered exponential reconnect, offline/online recovery, StrictMode safety, and subtle `4`/`6`/`W` visual flashes (reduced-motion safe)
  - Reproducible 50-client native `ws` load test (`npm run load:ws`)

**Not yet implemented (scheduled):**
- Phase 4: Over predictions (`0-5`, `6-10`, `11+`) & live leaderboard
- Phase 5: Fan chat, 5 msg/10s rate limit, AI moderation (`422`)
- Phase 6: AI commentary, grounded Q&A (`Ask the Match`), innings summary
- Phase 7–9: Complete UX polish, Redis multi-instance scaling, bonus features, deployment benchmark

## Quick Start (Local)
```powershell
Copy-Item .env.example backend\.env   # Fill DATABASE_URL & 32+ char JWT_SECRET
npm install
npm run db:generate
npm run db:deploy
npm run db:seed
npm run dev:backend                   # API + simulator + native /ws hub
npm run dev:frontend                  # Vite dev server at http://localhost:5173
```

## Verification & Load Test Commands
```powershell
npm run typecheck
npm test                              # Unit & API contract tests (pass RUN_DB_TESTS=true + TEST_DATABASE_URL for isolated DB/WS tests)
npm run build
npm run load:ws -- --clients=50 --duration=65 --interval=2000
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
