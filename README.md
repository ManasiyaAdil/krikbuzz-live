# Krikbuzz Live

A real-time simulated cricket match centre built for the **Full Stack Developer — Build** track.

> **Disclaimer:** Krikbuzz Live simulates fictional teams (**Deccan Volt** vs **Coastal Titans**) and fictional players. Simulated scores are clearly labeled and are not real international cricket results.

## Current Status: Phase 5 (Realtime Fan Chat, Rate Limiting & AI Moderation)

Implemented through Phase 5:
- **Phase 1:** Express + strict TypeScript, PostgreSQL 18.7 (Neon) + Prisma 6.19.3, bcrypt/JWT auth, backend RBAC, Helmet, CORS, rate limit, Zod validation, CI workflow
- **Phase 2:** Pure cricket rules/stats/events engine, always-live simulated 5-over match (`id: "demo"`), row-locked `SELECT ... FOR UPDATE` transactions, looping `MatchCycle`s, `GET /api/matches`, `GET /api/matches/:id/balls?since=0`, `GET /api/matches/:id/scorecard`, admin-only `POST /api/matches/:id/simulate`
- **Phase 3:** Native `ws` WebSocket hub at `/ws?matchId=demo&since=0`, lossless race-safe replay-to-live transition, fast-path post-commit publish, heartbeat, backpressure (`1013`), React `useMatchWebSocket` hook, 50-client load test (`--no-reconnect` & `--chat-slow-ms`)
- **Phase 4:** Atomic over predictions (`0-5`, `6-10`, `11+`), `10/3/0` scoring, voided unplayed overs, startup crash recovery, cumulative/current leaderboard (`GET /api/matches/:id/leaderboard`), non-ball WS events (`prediction_window`, `leaderboard_updated`), responsive Prediction Card & Live Leaderboard UI
- **Phase 5:**
  - `POST /api/matches/:id/chat` (Bearer JWT, `201`/`400`/`401`/`404`/`422`/`429` + `Retry-After`/`503`) and cursor-paginated `GET /api/matches/:id/chat`
  - True rolling sliding-window rate limiter (**5 submissions per user per rolling 10s** across all tabs/sessions, counted BEFORE AI calls, behind Redis-ready `ChatRateLimiter` interface)
  - 9-step moderation pipeline: normalization (NFKC + zero-width strip), high-confidence deterministic EN/HI/Hinglish/obfuscated abuse check (`422`), official `@google/genai` provider (`GeminiAiProvider`, default `gemini-3.5-flash-lite`, structured JSON + Zod parse + timeout/retry/semaphore), prompt-injection defense-in-depth, **fail-closed `503`** when AI provider is unavailable
  - Non-ball WebSocket `chat` broadcast (no fake `seq`, match-isolated, approved messages only, zero private fields)
  - XSS-safe plain-text `ChatPanel` UI with smart auto-scroll, char counter (`0/500`), `422` clear, and `429`/`503` text preservation for retry
  - *(Genuine live Gemini API verification is currently **pending/unverified** because `GEMINI_API_KEY` is not yet configured in `backend/.env`.)*

**Not yet implemented (scheduled):**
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
