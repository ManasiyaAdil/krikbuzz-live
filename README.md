# Krikbuzz Live

A real-time simulated cricket match centre built for the **Full Stack Developer — Build** track.

> **Disclaimer:** Krikbuzz Live simulates fictional teams (**Deccan Volt** vs **Coastal Titans**) and fictional players. Simulated scores are clearly labeled and are not real international cricket results.

## Current Status: Phase 6 (Genuine AI Commentary, Grounded Q&A & Innings Summaries)

Implemented and verified through Phase 6 (with **real `gemini-3.5-flash-lite` API**):
- **Phase 1:** Express + strict TypeScript, PostgreSQL 18.7 (Neon) + Prisma 6.19.3, bcrypt/JWT auth, backend RBAC, Helmet, CORS, rate limit, Zod validation, CI workflow
- **Phase 2:** Pure cricket rules/stats/events engine, always-live simulated 5-over match (`id: "demo"`), row-locked `SELECT ... FOR UPDATE` transactions, looping `MatchCycle`s, `GET /api/matches`, `GET /api/matches/:id/balls?since=0`, `GET /api/matches/:id/scorecard`, admin-only `POST /api/matches/:id/simulate`
- **Phase 3:** Native `ws` WebSocket hub at `/ws?matchId=demo&since=0`, lossless race-safe replay-to-live transition, fast-path post-commit publish, heartbeat, backpressure (`1013`), React `useMatchWebSocket` hook, 50-client load test (`--no-reconnect` & `--chat-slow-ms`)
- **Phase 4:** Atomic over predictions (`0-5`, `6-10`, `11+`), `10/3/0` scoring, voided unplayed overs, startup crash recovery, cumulative/current leaderboard (`GET /api/matches/:id/leaderboard`), non-ball WS events (`prediction_window`, `leaderboard_updated`), responsive Prediction Card & Live Leaderboard UI
- **Phase 5:** `POST /api/matches/:id/chat` (`201`/`400`/`401`/`404`/`422`/`429` + `Retry-After`/`503`), cursor-paginated `GET /api/matches/:id/chat`, rolling 5/10s limiter, deterministic + **live verified `gemini-3.5-flash-lite` moderation (`8/8` cases passed)**, XSS-safe `ChatPanel` UI
- **Phase 6:**
  - Async ball-by-ball AI commentary worker (`CommentaryService`) with bounded queue, concurrency limit, exponential backoff, circuit breaker, daily request budget (`AI_COMMENTARY_MAX_REQUESTS_PER_DAY`), restart recovery, semantic grounding validation, idempotent persistence (never overwrites verified `ai` with late `fallback`), and non-ball WS `commentary_updated` (`ballSeq`, NO `seq`)
  - Exact `POST /api/matches/:id/ask` (`{"question":"..."}` → `{"answer":"..."}`) backed by cycle-isolated `MatchFactsService`, prompt-injection/secret refusals, deterministic DB rendering, and constrained Gemini intent classification
  - Good-to-have **G2**: async 3-highlight grounded `InningsSummaryService` with semantic boundary math validation, idempotent `InningsSummary` persistence, `GET /api/matches/:id/summaries`, and non-ball WS `innings_summary` event
  - Responsive `AskMatchPanel`, `InningsSummaryPanel`, and inline `AI Commentary` / `Deterministic fallback` badges in Ball-by-Ball Feed

**Not yet implemented (scheduled):**
- Phase 7: Complete UI/UX & accessibility polish
- Phase 8: Redis pub/sub multi-instance scaling & bonus features
- Phase 9: Final security audit, public WSS 50-client benchmark, contract testing & deployment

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
