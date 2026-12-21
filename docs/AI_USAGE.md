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
