# Architecture & Technical Decisions — Krikbuzz Live

## ADR-001: Express 4 + Strict TypeScript
- **Decision:** Use `express@4.21.2` with strict TypeScript (`strict`, `noUnusedLocals`, `noUnusedParameters`, `noImplicitReturns`).
- **Why:** Stable ecosystem compatibility with `helmet`, `cors`, `express-rate-limit`, `supertest`, and `@types/express`.

## ADR-002: Prisma 6 + PostgreSQL
- **Decision:** Pin Prisma `^6.5.0` with PostgreSQL datasource and explicit relational models.
- **Why:** Mature `prisma-client-js` generator, strong transaction support for Phase 2/4 concurrency, and predictable migration SQL generation. No SQLite or in-memory fallback is substituted for PostgreSQL.

## ADR-003: `bcryptjs` for Password Hashing
- **Decision:** Use pure-JavaScript `bcryptjs` (cost factor 12 in production/admin script, 4 in unit tests).
- **Why:** Produces standard bcrypt hashes compatible with `bcrypt.compare` without requiring native C++ build tools (`node-gyp` / Python / MSVC) on Windows developer machines or minimal containers.

## ADR-004: Separate `MatchCycle` Identity from Public Match ID `"demo"`
- **Decision:** Keep `Match.id = "demo"` stable forever with monotonically increasing `currentSeq`, while each loop creates a new `MatchCycle` row linked to its own `Innings`, `Ball`, and `Prediction` rows.
- **Why:** Prevents prediction identity collisions and scorecard corruption when the continuously looping demo match restarts, without ever resetting WebSocket replay sequence numbers.

## ADR-005: Repository Injection for Testability
- **Decision:** `createApp()` accepts an optional `userRepository` implementation defaulting to `PrismaUserRepository`.
- **Why:** Enables fast, honest unit testing of HTTP/auth/security/RBAC layers when PostgreSQL isn't running locally, while keeping `server.ts` strictly bound to PostgreSQL and clearly isolating live DB tests in `tests/backend/db.integration.test.ts`.

## ADR-006: Zod 3 + Explicit Env Validation
- **Decision:** Validate request bodies and startup env vars with Zod. Public signup omits `role` and service layer hardcodes `role = 'fan'`.
- **Why:** Prevents privilege escalation and fails fast on weak or missing `JWT_SECRET`, while keeping `GEMINI_API_KEY` and `REDIS_URL` optional in Phase 1.

## ADR-007: Fictional Teams & Honest Phase 1 UI
- **Decision:** Seed two original fictional teams (**Deccan Volt** and **Coastal Titans**) with 11 fictional players each. Phase 2–6 UI modules are marked as upcoming rather than mocked with fake live scores.
- **Why:** Avoids trademark/impersonation issues and satisfies engineering honesty guidelines.

## ADR-008: Row-Level `FOR UPDATE` Locking + Roster Caching in Simulation Engine
- **Decision:** Serialize all deliveries per match using PostgreSQL `SELECT id FROM matches WHERE id = $1 FOR UPDATE` inside a Prisma interactive transaction, and cache immutable fictional team/player rosters per `matchId` in memory inside `PrismaMatchRepository`.
- **Why:** Guarantees atomic sequence allocation, prevents duplicate deliveries under concurrent requests/instances, and reduced WAN round-trips against Singapore Neon — lowering measured delivery intervals from `avg 3024ms` (11/21 under 3s) down to `avg 2038ms` (`max 2504ms`, 15/15 under 3s).

## ADR-009: Defer Major Breaking Dependency Upgrades from `npm audit`
- **Decision:** Document existing `npm audit` advisories instead of running `npm audit fix --force`.
- **Why:** All remaining fixes require major breaking upgrades (`zod@4`, `react-router-dom@7`, `vitest@5`, or upstream Prisma config dependency updates). Mitigations are active: bounded Zod schemas, client-only SPA routing without SSR `deserializeErrors` or untrusted redirects, and dev-only Vitest.

## ADR-010: Single-Source-of-Truth Batting & Bowling Stats
- **Decision:** Compute batter and bowler statistics directly from committed `Ball` rows per innings rather than maintaining duplicate mutable stat counters.
- **Why:** For a 5-over showcase (~30–40 balls per innings), aggregation is instantaneous and eliminates any risk of stats drifting out of sync with delivery history.

## ADR-011: Native `ws` Library + Fast-Path Post-Commit Fan-Out
- **Decision:** Use native `ws` (`noServer: true`, `perMessageDeflate: false`, `maxPayload: 4096`) and publish `ball_committed` immediately after `prisma.$transaction` commits using an in-memory `fastScoreboard` snapshot before running the extra `getMatchSummaryById()` read.
- **Why:** Satisfies the exact `/ws` contract without Socket.IO overhead, avoids per-client DB queries, and dropped 50-client commit-to-client latency from `p50 576ms / max 1462ms (50 over 1000ms)` down to **`p50 3ms / p95 8ms / max 571ms (0 over 1000ms)`**.

## ADR-012: Single-Instance Transport Abstraction (Redis Deferred to Phase 8)
- **Decision:** Abstract WebSocket fan-out behind `WsBroadcastTransport` (`InProcessWsBroadcastTransport` in Phase 3) and explicitly document single-instance simulator leadership limits.
- **Why:** Keeps Phase 3 focused and clean while allowing Redis pub/sub to drop in cleanly during Phase 8 without rewriting replay or connection state logic.

## ADR-013: Shared Match Row Lock for Predictions & Over Starts
- **Decision:** Both `simulateOneDelivery()` and `placePredictionAtomic()` acquire `SELECT id FROM matches WHERE id = $1 FOR UPDATE` inside Prisma transactions before reading/writing cycle state.
- **Why:** Eliminates the classic check-then-act race where a prediction sneaks in after an over starts, while guaranteeing identical lock ordering (zero deadlocks).

## ADR-014: Settlement Policy for Incomplete vs Unplayed Overs
- **Decision:** Started overs that end early due to all-out or chase completion are settled using actual total runs scored (including extras). Overs that never start in a completed innings are marked `status: "voided"` with `0` points so they remain distinguishable from incorrect guesses.
- **Why:** Fair, deterministic, and preserves complete auditability.

## ADR-015: Cumulative Default Leaderboard with Optional Cycle Filter
- **Decision:** `GET /api/matches/:id/leaderboard` defaults to cumulative totals across all cycles (`?cycle=all`) and supports optional `?cycle=current`. Tie-break: `totalPoints DESC`, `correctCount DESC`, `userId ASC`.
- **Why:** Rewards ongoing fan engagement across the continuously looping demo match while keeping ranking 100% deterministic.

## ADR-016: Fail-Closed AI Moderation & Pre-AI Rolling Rate Limiting
- **Decision:** Count every eligible chat submission against the rolling sliding-window rate limiter (`5` / `10_000ms` per user) **before** calling Gemini, run deterministic high-confidence EN/HI/Hinglish abuse checks first (`422`), and return HTTP `503` whenever Gemini is unconfigured, timed out, quota-limited, or returns invalid JSON/schema.
- **Why:** Prevents abusive spam from draining paid Gemini quota, ensures no unmoderated abuse slips through during outages, and keeps the chat service decoupled from the live cricket simulator and ball WebSocket feed.

## ADR-017: Dynamic ESM Import for `@google/genai` `3.12.0` + `gemini-3.5-flash-lite`
- **Decision:** Lazily `import('@google/genai')` inside `GeminiAiProvider` (Node 22 CJS runtime) and default to `gemini-3.5-flash-lite` (configurable via `GEMINI_MODEL`).
- **Why:** `@google/genai` `3.12.0` ships ESM-only Node entrypoints; lazy dynamic import avoids CJS `ERR_REQUIRE_ESM` issues, keeps startup instant when `GEMINI_API_KEY` is unset, and introduced `0` new production audit advisories.

## ADR-018: In-Memory Rolling Rate Limiter Behind `ChatRateLimiter` Interface
- **Decision:** Use `InMemorySlidingWindowRateLimiter` for single-instance Phases 5–7 instead of holding a PostgreSQL lock across external Gemini API calls.
- **Why:** True sliding window prevents fixed-window boundary bursts without adding DB contention to the ball simulator; behind `ChatRateLimiter`, Redis sorted sets (`ZSET`) can replace it cleanly in Phase 8 for multi-instance consistency.

## ADR-019: Hybrid Grounded Q&A (Allowlisted Intent + Deterministic DB Rendering)
- **Decision:** Use Gemini only to classify natural-language question intent into an allowlisted enum (`ASK_INTENTS`) and render every numeric cricket answer deterministically from cycle-isolated PostgreSQL snapshots (`MatchFactsService`).
- **Why:** Eliminates LLM hallucination of scores, players, wickets, and SQL, guarantees exact accuracy across ties/extras/cycles, and keeps Q&A operational via deterministic fallback during Gemini outages.

## ADR-020: Semantic Boundary Validation & Daily Commentary Request Budget
- **Decision:** Validate meaning (not only numeric whitelists) in both `validateBallCommentary()` and `validateInningsHighlights()`, cap commentary calls with `AI_COMMENTARY_MAX_REQUESTS_PER_DAY` (default `500`), and guard with a `3`-failure/`30s` circuit breaker.
- **Why:** Live browser QA caught a real `gemini-3.5-flash-lite` cross-stat hallucination (`8 sixes` in a `38`-run knock) that bypassed a naive numeric whitelist, and continuous 2s polling would otherwise generate ~43,200 calls/day.

## ADR-021: Move Away from Retired `gemini-2.0-flash` to `gemini-3.5-flash-lite`
- **Decision:** Configure `GEMINI_MODEL=gemini-3.5-flash-lite` across `.env.example`, `backend/.env`, and code default.
- **Why:** Official `ai.google.dev` docs confirm `gemini-2.0-flash` was shut down on June 1, 2026 and `gemini-2.5-flash` deprecated/auto-routed as of December 1, 2026.

## ADR-022: Micro-Batched AI Commentary for Quota Sustainability
- **Decision:** Default `AI_COMMENTARY_BATCH_SIZE=6` and `AI_COMMENTARY_BATCH_WAIT_MS=4000ms` with strict per-`seq` validation (`validateBatchedCommentary()`).
- **Why:** Cuts daily provider requests **6×** (`~43,200 → ~7,200 RPD` at 2s/ball; `~4,320 RPD` at batch `10`) with zero cross-ball leakage, while keeping `AI_COMMENTARY_MAX_REQUESTS_PER_DAY` active for free-tier protection.

## ADR-023: Admin-Only Operational Metrics & Route-Level Code Splitting
- **Decision:** Protect `GET /api/matches/:id/ai-metrics` with `authenticate + requireRole('admin')` and lazy-load `/login`, `/signup`, `/profile`, `/admin`, and `*` routes via `React.lazy`.
- **Why:** Keeps internal queue/budget telemetry private and shrank the initial live match-centre JS bundle from `270.10 kB` down to `259.65 kB` (`76.22 kB` gzip) even after adding charts and jump navigation.

## ADR-024: Designated Leader Worker + Fail-Closed Redis Scaling
- **Decision:** Explicitly assign `SIMULATOR_ENABLED=true` & `AI_WORKER_ENABLED=true` to one leader instance and run additional gateways with both set to `false` over `RedisWsBroadcastTransport`. Refuse startup when `REDIS_ENABLED=true` without `REDIS_URL`.
- **Why:** Prevents doubled ball cadence, duplicate AI commentary/summaries, and unsafe fallback to per-process rate limiters in multi-instance deployments.

## ADR-025: Standards-Based Web Push with Strict SSRF Filtering & Sensitive Cache Exclusion
- **Decision:** Validate every push subscription endpoint (`https:` only, blocking loopback/private/link-local/metadata/IPv6-private/credentialed URLs) and exclude `/api/auth`, `/api/admin`, `/api/push`, `/predictions`, `/chat`, `/ask`, and `/ws` from `sw.js` caches.
- **Why:** Protects server-side outbound requests from SSRF and prevents private tokens/predictions from ever persisting in shared browser caches.

## ADR-026: Single-Origin Production Hosting & DNS-Rebinding Push Protection
- **Decision:** Serve built `frontend/dist`, Express `/api/*`, and native `/ws` from the same Node.js server when `NODE_ENV=production`, default frontend API/WS URLs to `window.location.origin`, and verify resolved IPs via `dns.lookup` before sending Web Push requests.
- **Why:** Simplifies HTTPS/WSS/CORS configuration for external evaluation, guarantees zero hardcoded `localhost` URLs in production bundles, and closes DNS-rebinding SSRF risk.
