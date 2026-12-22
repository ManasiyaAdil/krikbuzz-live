# Architecture — Krikbuzz Live (Through Phase 4)

```mermaid
flowchart LR
  Clients["Web Clients & 50+ WS Clients"] <-->|WS /ws + non-ball events| WSHub["MatchWebSocketHub (ws)"]
  Clients -->|REST + Bearer JWT| API["Express API (TypeScript)"]
  API --> MatchSvc["MatchService"]
  API --> PredSvc["PredictionService"]
  Scheduler["MatchSimulatorScheduler (2000ms)"] --> MatchSvc
  MatchSvc -->|SELECT FOR UPDATE on matches| MatchRepo["PrismaMatchRepository"]
  PredSvc -->|SELECT FOR UPDATE on matches| PredRepo["PrismaPredictionRepository"]
  MatchRepo -->|Fast-path post-commit| EventBus["InProcessMatchEventBus"]
  EventBus -->|Sync fast-path| WSHub
  EventBus -->|Async setImmediate| PredSvc
  PredSvc -->|prediction_window & leaderboard_updated| WSHub
  MatchRepo --> PG[("Neon PostgreSQL 18.7")]
  PredRepo --> PG
```

## Phase 4 Predictions & Atomic Locking
- **Shared lock order (zero deadlocks):** Both `PrismaMatchRepository.simulateOneDelivery()` and `PrismaPredictionRepository.placePredictionAtomic()` acquire `SELECT id FROM matches WHERE id = $1 FOR UPDATE` first inside `prisma.$transaction`.
- **Over-start lock:** On the first delivery of an over (legal ball, wide, or no-ball), the simulator atomically flips all `pending` predictions for `(matchCycleId, inningsNumber, overNumber)` to `status = 'locked'`. Any late `POST /predictions` request sees the ball row and returns HTTP `409 PREDICTION_LOCKED`.
- **Uniqueness & cycle isolation:** Database constraint `@@unique([userId, matchCycleId, inningsNumber, overNumber])` guarantees one prediction per fan per over per cycle. Demo match loops create a new `MatchCycle` row so historical predictions are preserved forever.
- **Durable idempotent settlement & crash recovery:**
  - `settleOverPredictions()` updates each row conditionally with `WHERE status IN ('pending', 'locked')`, preventing double-awarded points even under repeated events.
  - Started overs that end early (all-out or chase achieved) are settled using actual runs scored (including extras).
  - Unplayed overs in completed innings are marked `status = 'voided'`, `points = 0` (distinguishable from wrong guesses).
  - On backend startup, `recoverPendingSettlements()` reconciles any stranded pending/locked rows belonging to completed overs or innings.
- **Non-blocking realtime path:** Settlement and leaderboard queries run inside `setImmediate()` listeners, keeping ball commit-to-client latency unaffected (`max 15ms` in Phase 4 50-client test).
- **Safe WS events:** `prediction_window` and `leaderboard_updated` carry **no `seq` field** so ball replay cursors and deduplication remain untouched. No private user predictions or emails are broadcast publicly.
- **Reconciliation improvement:** `WS_RECONCILE_INTERVAL_MS` tuned to `4000ms`, skipping DB cursor checks whenever a live `ball_committed` event arrived within the last `3000ms` (faster dropped-event recovery with zero extra queries during healthy live flow).

## Phase 5 Fan Chat, Rolling Rate Limit & AI Moderation
- **9-step pipeline (`backend/src/services/chat.service.ts`):**
  1. JWT authentication (`userId` strictly from verified token, never request body).
  2. Normalization (`NFKC`, strip zero-width/control chars, collapse whitespace) & Zod validation (`1..500`).
  3. Match existence check (`404`).
  4. Atomic true rolling sliding-window rate limit (`5` per `10_000ms` per `userId`, behind Redis-ready `ChatRateLimiter` interface; counted BEFORE AI calls so rejected abuse cannot drain Gemini quota; no DB lock held while awaiting Gemini).
  5. Fast deterministic high-confidence abuse safeguard (EN/HI/Hinglish threats, hate speech, severe abuse, obfuscated variants including stripped whitespace/punctuation/leetspeak) → `422`.
  6. Genuine Gemini AI moderation via official `@google/genai` SDK (`GeminiAiProvider`, dynamic ESM import for CJS Node 22 compatibility, configurable `GEMINI_MODEL`, default `gemini-3.5-flash-lite`, structured JSON schema, `temperature: 0`, `maxOutputTokens: 160`, `5000ms` timeout, `1` bounded retry, `4` concurrent semaphore slots, strict Zod parse).
  7. Prompt-injection defense-in-depth (`<user_message>` delimiter escaping + regex fallback blocking obvious override attempts even if model returned `allowed: true`).
  8. Persist ONLY approved messages in existing `ChatMessage` table (`moderationStatus: approved`; no schema migration needed).
  9. Publish non-ball `chat` WS event (`type: "chat"`, NO `seq` field) strictly to the target match room.
- **Fail-closed outage policy:** If `GEMINI_API_KEY` is missing, times out, hits quota, or returns invalid JSON/schema, clear abuse is still blocked with `422` and all other messages return HTTP `503` (never silently approved unmoderated). Gemini outages cannot affect the simulator, predictions, leaderboard, or ball WebSocket feed.
- **Single-instance limitation:** `InMemorySlidingWindowRateLimiter` resets on process restart and does not share counters across multiple backend instances. Designed behind `ChatRateLimiter` for drop-in Redis sorted-set (`ZSET`) replacement in Phase 8.

## Phase 6 Async AI Commentary, Grounded Q&A & Innings Summaries
- **Per-task provider isolation (`GeminiAiProvider`):** Separate concurrency semaphores for `moderation` (`4`), `commentary` (`2`), `ask` (`3`), and `summary` (`2`) ensure one slow AI feature never starves another. Default timeout tuned to `8000ms` based on real observed `gemini-3.5-flash-lite` latency (`0.9s–2.7s`).
- **Async commentary worker (`CommentaryService`):** Subscribes to `ball_committed` via `setImmediate()`, bounded queue (`60`), circuit breaker (`3` consecutive failures → `30s` open), daily request budget (`AI_COMMENTARY_MAX_REQUESTS_PER_DAY`, default `500`), startup recovery (`recoverPendingCommentary()`), and idempotent persistence guarding against late fallbacks overwriting verified `ai` rows.
- **Semantic grounding (`ai/grounding.ts`):** Rejects invented shot zones, crowd/stadium reactions, speed/distance/weather/emotion words, unknown names, contradictory wickets/dismissals/extras, ungrammatical `"1 runs"`, and mathematically impossible boundary counts (e.g., player `N sixes` where `N*6 > runs` or `N != topScorer.sixes`).
- **Grounded Match Q&A (`MatchFactsService` + `AskService`):** Builds cycle-isolated PostgreSQL snapshots using shared `cricket/rules.ts` & `cricket/stats.ts`. Untrusted questions hit prompt-injection/secret guards, fast deterministic intent matching (or constrained Gemini intent classification), and **deterministic factual rendering** — the LLM never queries SQL or invents numbers.
- **Innings summaries (G2, `InningsSummaryService`):** Runs asynchronously on `innings_completed` via `setImmediate()`, persists exactly 3 distinct grounded highlights (`@@unique([inningsId])`), supports startup recovery (`recoverPendingSummaries()`), and broadcasts non-ball `innings_summary` WS events.

## Phase 7 Design System, Micro-Batched AI & Security Hardening
- **Micro-batched commentary (`CommentaryService` + `GeminiAiProvider`):** Configurable `AI_COMMENTARY_BATCH_SIZE` (`6`) and `AI_COMMENTARY_BATCH_WAIT_MS` (`4000ms`) cuts daily API calls **6×** (`~43,200 → ~7,200 RPD` at 2s/ball; `~4,320 RPD` at batch `10`). `validateBatchedCommentary()` rejects foreign, duplicate, or missing `seq`s and validates each ball independently against its own facts.
- **Stronger semantic grounding:** Rejects batting/bowling cross-attribution swaps, `>10` wicket claims, and impossible `N*6 > runs` / `N*4 > runs` boundary totals.
- **Security hardening:** `GET /api/matches/:id/ai-metrics` restricted to `admin` role (`401`/`403`); `scripts/check-secrets.cjs` runs in CI to block leaked API keys or live DB URLs without printing secret values.
- **Frontend performance & UX:** Reusable `:root` design tokens, `React.lazy` route-level splitting (`/login`, `/signup`, `/profile`, `/admin`), real-data `MatchCharts`, sticky Quick Section Jump bar (`scroll-mt-32`), and `isAuthenticated && token` gating to stop unauthenticated `predictions/me` `401` noise.

## Phase 8 Multi-Instance Redis Architecture & Scaling to 100,000 Fans
- **Designated Leader + Stateless Gateways:** One instance runs `SIMULATOR_ENABLED=true`, `AI_WORKER_ENABLED=true` (executes timer, settlement recovery, commentary batch worker, innings summaries, push dispatch). Additional instances run with `SIMULATOR_ENABLED=false`, `AI_WORKER_ENABLED=false`, serving REST + WebSockets via `RedisWsBroadcastTransport` (separate publisher/subscriber connections, `originInstanceId` echo suppression, TLS-ready `rediss://`).
- **Fail-closed distributed mode:** Setting `REDIS_ENABLED=true` without `REDIS_URL` aborts startup instead of silently falling back to unsafe per-process memory coordination. Redis Pub/Sub is non-durable; PostgreSQL remains the authoritative replay source of truth.
- **Distributed Rate Limiter & Quota:** `RedisSlidingWindowRateLimiter` (Lua `ZSET` 5 msgs/10s shared across instances/tabs/sessions) + `RedisAiQuotaTracker` (atomic `INCR`/`EXPIRE` daily budget).
- **What breaks first at 100,000 concurrent fans (theoretical analysis vs tested `50`-client localhost capacity):**
  1. **Single Node.js WS gateway memory & file descriptors** (needs horizontal fleet behind L4/L7 LB with ~10k–25k sockets/node).
  2. **Reconnect replay stampede against PostgreSQL** (100k fans reconnecting simultaneously need Redis-cached recent ball ring buffer + CDN/edge caching + jittered client backoff).
  3. **JSON serialization CPU** (already mitigated partially by single-serialization per room; at 100k, move to worker-sharded Redis channels or dedicated Go/Rust/uWebSockets fan-out tier).
  4. **Neon/PostgreSQL connection pool limits** (PgBouncer/Neon pooler + read replicas for scorecards/leaderboards).
  5. **Push dispatch fan-out** (250-sub cap must move to a queued worker pool with Redis/SQS).
  - *Tested capacity:* `50` simultaneous WS clients on localhost (`max 16ms` fan-out). `100,000` is architectural planning only — never claimed as tested.
