# AI Usage Log — Krikbuzz Live

Honest record of where AI assisted development, how code was reviewed/verified, and where deterministic logic is intentionally preferred.

## Phase 1
- **Where AI assisted:** Scaffolding repository layout, writing TypeScript Express boilerplate, Prisma schema drafting, React/Tailwind responsive UI shell, unit test suites, and documentation templates.
- **Why AI was used:** Accelerate clean boilerplate setup so focus remains on correctness, security boundaries, and thorough verification before the competition deadline.
- **Manual review checklist (to be completed by developer):**
  - Review `backend/prisma/schema.prisma` unique constraints and `MatchCycle` isolation.
  - Review `backend/src/services/auth.service.ts` role lock (`role: 'fan'`).
  - Review `backend/src/middleware/auth.middleware.ts` DB role re-check.
  - Review `backend/prisma/create-admin.ts` credential handling.
- **How generated code was verified:** Automated checks run in terminal (`prisma validate`, `prisma generate`, `tsc --noEmit`, `vitest run`, `vite build`, and live browser checks). Live PostgreSQL migration/integration verification is explicitly marked pending until PostgreSQL is installed locally.
- **Where deterministic logic was preferred over AI:**
  - All authentication, password hashing (bcrypt), JWT signing/verification, role checks, and input validation (Zod).
  - Database constraints and future cricket scoring, run-rate math, prediction locking, and chat rate limiting.
  - No Gemini/LLM calls exist in Phase 1.

## Phase 2
- **Where AI assisted:** Pure cricket rules engine (`rules.ts`, `stats.ts`, `events.ts`), transactional `PrismaMatchRepository` with row locking, `MatchSimulatorScheduler`, match/replay/scorecard/simulate REST handlers, React live scoreboard + `ScorecardPanel`, unit/API/integration tests, and documentation updates.
- **How generated code was verified:** `tsc --noEmit` (backend + frontend), 34/34 backend tests (including live isolated `krikbuzz_test` Neon DB concurrency/rollback/restart/full-cycle tests), 5/5 frontend tests, production builds, 65s live soak + 32s optimized soak, backend restart continuity test, and live desktop/mobile browser verification (including fixing a discovered mobile table overflow).
- **Where deterministic logic was preferred over AI:**
  - 100% of cricket scoring, overs formatting, CRR/RRR/SR/Econ math, strike rotation, dismissal validation, sequence allocation, and ball-by-ball descriptions (`descriptionSource: "deterministic"`, `isAiGenerated: false`). No LLM calls exist in Phase 2.

## Phase 3
- **Where AI assisted:** Native `ws` protocol (`protocol.ts`), transport abstraction (`publisher.ts`), race-safe `MatchWebSocketHub` (`hub.ts`), fast-path post-commit publish hook, React `useMatchWebSocket` hook + live flash UX, native `ws` integration tests, 50-client load test (`tests/load/ws-load-test.ts`), and docs.
- **How generated code was verified:** `tsc --noEmit`, 42/42 backend tests (incl. 6 native `ws` integration tests), 5/5 frontend tests, production builds, 3 iterative 50-client 60s load tests (catching & fixing WAN commit-to-publish delay), live multi-tab & offline/online browser QA, and a full `public` DB integrity audit (`253/253` balls, `0` gaps, `0` dupes, 5 cycles).
- **Where deterministic logic was preferred over AI:** All replay ordering, buffering, gap reconciliation, heartbeat, backpressure, sequence deduplication, and Origin validation. No Gemini/LLM calls exist in Phase 3.

## Phase 4
- **Where AI assisted:** Additive Prisma migration, pure prediction rules/scoring matrix (`predictions/rules.ts`), transactional `PrismaPredictionRepository`, async `PredictionService` with startup crash recovery, prediction/leaderboard controllers & non-ball WS events, React `PredictionPanel` & `LeaderboardPanel`, unit/API/DB-race tests, and docs.
- **How generated code was verified:** `prisma migrate deploy` on both `public` & `krikbuzz_test`, `tsc --noEmit`, 48/48 backend tests (incl. race, concurrent duplicate, wide/no-ball lock, idempotent settlement, voiding, crash recovery), 5/5 frontend tests (caught & fixed stale-REST leaderboard overwrite bug), 50-client WS regression benchmark (`max 15ms`), and live multi-fan HTTP+WS E2E script.
- **Where deterministic logic was preferred over AI:** 100% of bucket mapping, `10/3/0` scoring, eligibility windows, atomic row locking, settlement idempotency, voiding policy, and leaderboard tie-breaking. No Gemini/LLM calls exist in Phase 4.

## Phase 5
- **Where AI assisted:** Reusable `AiProvider` interface (`ai/provider.ts`), `GeminiAiProvider` using official `@google/genai` `3.12.0` (`ai/gemini.provider.ts`), deterministic EN/HI/Hinglish/obfuscated safety safeguard (`ai/deterministic-moderation.ts`), rolling sliding-window rate limiter (`chat/rate-limiter.ts`), `ChatRepository`/`ChatService`/`ChatController`, non-ball WS `chat` broadcast, XSS-safe `ChatPanel.tsx`, unit/API/DB-WS/frontend tests, slow-AI load test extension, and docs.
- **How generated code was verified:** `tsc --noEmit`, 63/63 backend tests (isolated `krikbuzz_test` schema), 10/10 frontend tests, production builds, 50-client steady baseline (`max 10ms` fan-out), 50-client slow-AI (`1500ms`) non-blocking test (`max 14ms` fan-out), and real desktop/mobile browser QA (recording saved).
- **Honest live-AI status:** `GEMINI_API_KEY` is currently empty in `backend/.env`, so genuine live Gemini moderation calls remain **unverified**; automated tests explicitly use `source: 'mock'` providers.
- **Where deterministic logic was preferred over AI:** Input normalization/length validation, rolling 5-per-10s rate limiting, high-confidence severe abuse/threat/obfuscated blocking, prompt-injection defense-in-depth fallback, strict Zod schema parsing, fail-closed `503` gating, plain-text React XSS defense, and WS room broadcasting.

## Phase 6
- **Where AI assisted:** Extended `GeminiAiProvider` with per-task concurrency semaphores (`moderation`, `commentary`, `ask`, `summary`), built `CommentaryService`, `MatchFactsService`, `AskService`, `InningsSummaryService`, semantic `grounding.ts` validator, `AskMatchPanel`, `InningsSummaryPanel`, automated tests, load test integration, and docs.
- **Real Gemini verification (`gemini-3.5-flash-lite`):**
  - Phase 5 moderation: **8/8** cases verified (7 live Gemini `1.0s–2.7s`, 1 deterministic obfuscated block `0ms`; 1 transient `10s` timeout retried cleanly).
  - Phase 6 E2E: **6/6** accepted (`six`, `wide`, `wicket`, `four` commentary, 3-highlight summary, natural-language Q&A + safe refusals).
  - Browser QA caught 1 real live hallucination (`"38 runs off 8 balls, hitting 8 sixes"`) and 1 grammar glitch (`"1 runs."`) — both fixed with semantic validation and regression unit tests.
- **Where deterministic logic was preferred over AI:** All cricket math, SQL facts querying, numerical rendering of `Ask the Match` answers, semantic grounding checks, prompt-injection/secret refusals, queue/circuit-breaker/budget controls, and idempotent DB persistence.

## Phase 7
- **Where AI assisted:** Micro-batched commentary (`generateBatchedBallCommentary`, `validateBatchedCommentary`), stricter batting/bowling attribution checks, design tokens (`index.css`), real-data `MatchCharts.tsx`, Quick Section Jump nav, `React.lazy` splitting, `scripts/check-secrets.cjs` CI scanner, regression tests, and docs.
- **Real Gemini batch verification:** `6` balls processed in **`1` API call** (`6/6 accepted`, `0` rejected, `6706ms`, clean `"1 run"` singular grammar, zero cross-ball leakage).
- **Where deterministic logic was preferred over AI:** All chart calculations (`Runs per Over`, `Cumulative Total`, `Scoring Mix`), secret scanning, route auth on `/ai-metrics`, session token validation, and batch sequence isolation checks.

## Phase 8
- **Where AI assisted:** `RedisWsBroadcastTransport`, Lua `RedisSlidingWindowRateLimiter`, `RedisAiQuotaTracker`, SSRF-safe `PushNotificationService`, PWA manifest/SW/PNG icon generator, offline scorecard helper, Voice `AskMatchPanel` integration, unit tests, and docs.
- **Honest verification status:** `94/94` automated tests passed. No fake Redis or fabricated push/mic verification was used; live two-instance Redis and live background Web Push await real `REDIS_URL` and VAPID keys + HTTPS deployment.
- **Where deterministic logic was preferred over AI:** Echo suppression, Lua rate limiting, atomic quota counters, SSRF IP/protocol checks, service-worker cache exclusions, and offline snapshot consistency.
