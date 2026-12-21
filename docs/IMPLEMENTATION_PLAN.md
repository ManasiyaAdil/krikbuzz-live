# Implementation Plan — Krikbuzz Live

Deadline: **26 December 2026, 11:59 PM IST** (uptime required until **31 January 2027**).

- [x] **Phase 1: Foundation, database schema, authentication & initial UI** (Neon PostgreSQL 18.7 verified, admin CLI + login + RBAC verified in isolated `krikbuzz_test` schema, secret scan clean)
- [x] **Phase 2: Cricket simulation engine & live scoreboard**
  - Pure rules/stats/event engine, `MatchSimulatorScheduler` (`BALL_INTERVAL_MS=2000`), `SELECT ... FOR UPDATE` transactions
  - `GET /api/matches`, `GET /api/matches/:id/balls?since=0`, `GET /api/matches/:id/scorecard`, admin-only `POST /api/matches/:id/simulate`
  - Live connected scoreboard, scorecard panel, deterministic ball feed, temporary HTTP polling (`2.5s`), admin manual simulate button
  - 34/34 backend tests (incl. isolated `krikbuzz_test` concurrency, rollback, restart recovery, and full match-cycle loop) + 5/5 frontend tests + live 65s & 32s optimized soak + browser desktop/mobile verification
- [x] **Phase 3: Native WebSocket, persistent sequencing & reconnect replay**
  - Native `ws` hub at `/ws?matchId=demo&since=0` with race-safe replay-to-live state machine, single serialization, fast-path post-commit publish, heartbeat, backpressure (`1013`), Origin check, connection limits, and Redis-ready `WsBroadcastTransport`
  - React `useMatchWebSocket` hook replacing HTTP polling with live push, dedup, gap recovery, jittered reconnect, offline/online recovery, StrictMode safety, and subtle `4`/`6`/`W` flashes
  - 42/42 backend tests (incl. 6 native `ws` integration tests) + 5/5 frontend tests + reproducible 50-client load test (`1200/1200`, `0` missing/dupe/out-of-order, `avg 26.4ms` / `max 571ms` commit-to-client, `avg 6.9ms` fan-out, `0` over 1000ms) + multi-tab & offline/online browser QA
- [x] **Phase 4: Predictions & leaderboard**
  - Additive Prisma migration (`voided` enum value + `actual_bucket` column) applied to `public` & `krikbuzz_test`
  - Atomic `SELECT ... FOR UPDATE` prediction placement & over-start lock, pure `10/3/0` scoring, idempotent settlement, voided unplayed overs, startup crash recovery
  - `POST /api/matches/:id/predictions`, `GET /api/matches/:id/leaderboard` (cumulative & `?cycle=current`), `/predictions/window`, `/predictions/me`, non-ball WS events (`prediction_window`, `leaderboard_updated`)
  - Responsive Prediction Card, Personal History & Live Leaderboard UI (stale-REST overwrite prevented)
  - 48/48 backend tests + 5/5 frontend tests + 50-client Phase 4 perf test (`max 15ms` commit-to-client & fan-out, `0` over 1000ms!) + live multi-fan HTTP+WS E2E check
  - *Phase 4 visual browser QA completed during Phase 5 browser pass (live bug fixed: `YOUR PREDICTIONS` now refreshes on WS `leaderboard_updated` & `prediction_window`).*
- [x] **Phase 5: Fan chat, moderation & rate limiting**
  - Reusable `AiProvider` interface + `GeminiAiProvider` (`@google/genai` `3.12.0`, default `gemini-3.5-flash-lite`, lazy ESM import, structured JSON + Zod, timeout, retry, concurrency limit, fail-closed `503`)
  - Deterministic EN/HI/Hinglish/obfuscated safety safeguard + prompt-injection defense-in-depth
  - True rolling sliding-window rate limiter (`5` / `10s` per user, Redis-ready interface)
  - `POST /api/matches/:id/chat` (`201`/`400`/`401`/`404`/`422`/`429` + `Retry-After`/`503`) & cursor-paginated `GET /api/matches/:id/chat`
  - Non-ball WS `chat` event (no `seq`, match-isolated, approved only) + XSS-safe `ChatPanel` UI
  - 63/63 backend tests + 10/10 frontend tests + 50-client steady baseline (`max 10ms` fan-out / `551ms` commit-to-client) + 50-client slow-AI (`1500ms`) chat regression test (`max 14ms` fan-out / `865ms` commit-to-client, `0` over `1s`) + real desktop/mobile browser QA (catching & fixing stale `YOUR PREDICTIONS` UI bug and `/profile` copy)
  - *Live Gemini verification completed in Phase 6 (8/8 real `gemini-3.5-flash-lite` moderation cases verified: normal praise, rivalry, strong criticism, Hinglish safe, EN abuse, Hinglish abuse, obfuscated deterministic `0ms`, prompt injection).*
- [x] **Phase 6: AI commentary, grounded Q&A & innings summary**
  - Additive Prisma migration (`CommentaryStatus` + metadata on `balls` & `innings_summaries`) deployed to `public` & `krikbuzz_test`
  - Extended `GeminiAiProvider` with per-task concurrency semaphores (`moderation`, `commentary`, `ask`, `summary`) & `8000ms` timeout
  - `CommentaryService` (async queue, circuit breaker, budget, recovery, idempotent WS `commentary_updated`), `MatchFactsService`, `AskService` (`POST /api/matches/:id/ask`), `InningsSummaryService` (`GET /api/matches/:id/summaries`, WS `innings_summary`), semantic `grounding.ts` validator
  - Frontend `AskMatchPanel`, `InningsSummaryPanel`, in-place WS `commentary_updated` handler & honest `AI Commentary` / `Deterministic fallback` badges
  - 72/72 backend tests + 12/12 frontend tests (**84/84 total**), real Gemini E2E (`6/6` accepted), 50-client slow-AI commentary+chat load test (`1500/1500`, `wsFanout max 15ms`, `simulator over3000ms: 0`), real desktop/mobile Gemini browser QA (catching & fixing live `8 sixes` hallucination and `"1 runs"` grammar bug!)
- [ ] **Phase 7: Complete UI/UX & accessibility polish**
- [ ] **Phase 8: Redis pub/sub multi-instance scaling & bonus features**
- [ ] **Phase 9: Security audit, 50-client WS benchmark, contract testing & deployment**
