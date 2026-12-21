# Krikbuzz Live

A real-time simulated cricket match centre built for the **Full Stack Developer — Build** track.

> **Disclaimer:** Krikbuzz Live simulates fictional teams (**Deccan Volt** vs **Coastal Titans**) and fictional players. Simulated scores are clearly labeled and are not real international cricket results.

## Current Status: Phase 4 (Atomic Over Predictions, Scoring & Live Leaderboard)

Implemented through Phase 4:
- **Phase 1:** Express + strict TypeScript, PostgreSQL 18.7 (Neon) + Prisma 6.19.3, bcrypt/JWT auth, backend RBAC, Helmet, CORS, rate limit, Zod validation, CI workflow
- **Phase 2:** Pure cricket rules/stats/events engine, always-live simulated 5-over match (`id: "demo"`), row-locked `SELECT ... FOR UPDATE` transactions, looping `MatchCycle`s, `GET /api/matches`, `GET /api/matches/:id/balls?since=0`, `GET /api/matches/:id/scorecard`, admin-only `POST /api/matches/:id/simulate`
- **Phase 3:** Native `ws` WebSocket hub at `/ws?matchId=demo&since=0`, lossless race-safe replay-to-live transition, fast-path post-commit publish, heartbeat, backpressure (`1013`), React `useMatchWebSocket` hook, 50-client load test (`npm run load:ws`)
- **Phase 4:**
  - Atomic over predictions (`0-5`, `6-10`, `11+`) serialized with the simulator via PostgreSQL `SELECT ... FOR UPDATE` on `matches`
  - Authoritative prediction eligibility windows (1-based innings & overs, locks on **first delivery** including wides & no-balls, no distant future overs)
  - Pure `10 / 3 / 0` scoring matrix (extras included), `voided` status for unplayed overs, `actual_bucket` persistence (additive migration)
  - Durable idempotent settlement + startup crash recovery (`recoverPendingSettlements()`)
  - Cumulative & current-cycle leaderboard (`GET /api/matches/:id/leaderboard`) with deterministic tie-breaking (`totalPoints DESC, correctCount DESC, userId ASC`) and **no private user fields**
  - Non-ball WebSocket events (`prediction_window`, `leaderboard_updated`) with **no fake `seq` field**
  - Responsive Prediction Card, Personal History panel, and Live Leaderboard UI

**Not yet implemented (scheduled):**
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
