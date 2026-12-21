# Krikbuzz Live

A real-time simulated cricket match centre built for the **Full Stack Developer — Build** track.

> **Disclaimer:** Krikbuzz Live simulates fictional teams (**Deccan Volt** vs **Coastal Titans**) and fictional players. Simulated scores are clearly labeled and are not real international cricket results.

## Current Status: Phase 2 (Cricket Simulation Engine & Live Scoreboard)

Implemented through Phase 2:
- **Phase 1:** Express + strict TypeScript, PostgreSQL + Prisma 6.19.3 (Neon verified), bcrypt/JWT auth, backend RBAC, Helmet, CORS, rate limit, Zod validation, responsive UI shell, CI workflow
- **Phase 2:**
  - Pure deterministic-testable cricket rules engine (`backend/src/cricket/rules.ts`, `stats.ts`, `events.ts`)
  - Always-live simulated 5-over match (`id: "demo"`) looping forever across `MatchCycle`s with globally monotonic `Ball.seq`
  - Transaction-safe PostgreSQL row-locked engine (`SELECT ... FOR UPDATE`) ensuring zero duplicate sequences under concurrent ticks or manual triggers
  - Automatic `MatchSimulatorScheduler` (default `BALL_INTERVAL_MS=2000` for headroom under 3s requirement) with chained `setTimeout`, restart recovery, and graceful shutdown
  - Exact endpoints: `GET /api/matches`, `GET /api/matches/:id/balls?since=0`, `GET /api/matches/:id/scorecard`, and admin-only `POST /api/matches/:id/simulate`
  - Live connected scoreboard, innings scorecard switcher, recent delivery pills, deterministic ball-by-ball feed (labeled clearly as deterministic, NOT AI), and temporary HTTP polling (`2.5s`)
  - Admin dashboard manual `Simulate 1 Delivery` control

**Not yet implemented (scheduled):**
- Phase 3: Native WebSocket (`/ws?matchId=demo&since=0`), ordered missed-ball replay before live events
- Phase 4: Over predictions (`0-5`, `6-10`, `11+`) & live leaderboard
- Phase 5: Fan chat, 5 msg/10s rate limit, AI moderation (`422`)
- Phase 6: AI commentary, grounded Q&A (`Ask the Match`), innings summary
- Phase 7–9: Complete UX, Redis scaling, bonus features, benchmark & deployment

## Quick Start (Local)
```powershell
Copy-Item .env.example backend\.env   # Fill DATABASE_URL & 32+ char JWT_SECRET
npm install
npm run db:generate
npm run db:deploy
npm run db:seed
npm run dev:backend                   # Starts API + automatic "demo" simulator
npm run dev:frontend                  # Starts Vite dev server at http://localhost:5173
```

## Scripts
- `npm run typecheck` — strict TypeScript checks across backend & frontend
- `npm test` — unit & API contract tests (DB integration tests require `RUN_DB_TESTS=true` + isolated `TEST_DATABASE_URL`)
- `npm run build` — production builds for backend & frontend
- `npm run db:validate` / `db:generate` / `db:deploy` / `db:seed` / `db:create-admin`

## Documentation
- [Architecture](docs/ARCHITECTURE.md)
- [API Contract](docs/API_CONTRACT.md)
- [Implementation Plan](docs/IMPLEMENTATION_PLAN.md)
- [Decisions](docs/DECISIONS.md)
- [AI Usage](docs/AI_USAGE.md)
- [Bug Fix Log](docs/BUG_FIX_LOG.md)
- [Test Report](docs/TEST_REPORT.md)
- [Walkthrough Guide](docs/WALKTHROUGH_GUIDE.md)
- [Deployment](docs/DEPLOYMENT.md)
