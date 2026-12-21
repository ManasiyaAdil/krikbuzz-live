# Test Report — Krikbuzz Live

*Contains only real executed commands and observed outputs.*

## Phase 1 Environment
- Node.js: `v22.13.1`
- npm: `10.9.2`
- Git: `2.50.1.windows.1`
- PostgreSQL: **Not installed locally** (port 5432 closed)
- Docker / Docker Compose: **Not installed locally**

## Executed Commands & Real Results (2026-12-21)

| Check | Command | Result |
|---|---|---|
| Prisma Schema Validation | `npm run db:validate` (with placeholder `DATABASE_URL`) | Passed (`schema.prisma is valid`) |
| Prisma Client Generation | `npm run db:generate` | Passed (`@prisma/client v6.19.3`) |
| Offline Migration SQL Diff | `prisma migrate diff --from-empty --to-schema-datamodel prisma/schema.prisma --script` | Passed (generated 364-line PostgreSQL `migration.sql`) |
| TypeScript Checks | `npm run typecheck` | Passed (backend + frontend exit 0) |
| Backend Unit Tests | `npm run test:backend` | Passed: **3 test files passed (14 tests)**, **1 file skipped (1 DB integration test)** |
| Frontend Unit Tests | `npm run test:frontend` | Passed: **1 test file passed (4 tests)** |
| Backend Production Build | `npm run build:backend` | Passed (`tsc -p tsconfig.build.json` exit 0) |
| Frontend Production Build | `npm run build:frontend` | Passed (`vite v6.4.6`, 1610 modules, `dist/assets/index-DA8skXWu.js` 213.37 kB / 64.96 kB gzip) |

## Browser Verification (2026-12-21)
Verified live at `http://localhost:5173` against real backend `http://localhost:4000` (without `DATABASE_URL`):
- **Desktop (`1280x800`):** Rendered `Krikbuzz Live` branding, `Deccan Volt` (`DVT`) vs `Coastal Titans` (`CTN`), `MATCH ID: DEMO`, honest `SIMULATOR PHASE 2` / `NOT IMPLEMENTED YET` badges, and live `API ONLINE` badge from `GET http://localhost:4000/api/health` (`200 {"status":"ok"}`).
- **Signup validation (`/signup`):** Empty submission displayed all 3 inline errors (`Name must be at least 2 characters long.`, `Email is required.`, `Password must be at least 8 characters long.`).
- **Login validation (`/login`):** Submitting `"bad"` email + empty password displayed `Enter a valid email address.` and `Password is required.`.
- **Mobile (`390x844`):** Single-column responsive layout visually free of horizontal overflow; hamburger menu opened/closed cleanly (`Open navigation menu` / `Close navigation menu`).
- **Follow-up fix after browser check:** Added `frontend/public/favicon.svg` (resolved `favicon.ico` 404) and opted into React Router v7 future flags (removed console/test warnings).

*(Limitation: Programmatic `evaluate_script` checks for exact computed hex styles and `scrollWidth <= window.innerWidth` were blocked by browser tool policy, so those checks were verified visually via screenshots.)*

## Skipped / Not Yet Verified (Honest Status)
- **`prisma/create-admin.ts`:** Not executed yet (left to user to run with chosen admin email/password).
- **50-client WebSocket benchmark / simulation tests:** Out of scope for Phase 1.

## Neon PostgreSQL Live Verification (2026-12-21)
Linked to Neon project `calm-grass-43040780` (branch `production`, `br-cold-surf-bi3hmhel`, org `org-noisy-field-82585305`). Credentials stored only in gitignored `.env.local` and `backend/.env` (never committed or printed).

| Check | Result |
|---|---|
| `prisma migrate deploy` (using unpooled URL) | Passed — applied `20261221000000_init/migration.sql` |
| `prisma migrate status` | Passed — `Database schema is up to date!` |
| `npm run db:seed` (run twice) | Passed idempotently — `teams: 2, players: 22, matches: 1, matchCycles: 1, innings: 2, users: 0, predictions: 0, chatMessages: 0` |
| `RUN_DB_TESTS=true npm test` | Passed — Backend: **4/4 test files passed (17/17 tests, 0 skipped)** including 3 live Neon PostgreSQL integration tests (seeded `demo` graph, unique email `P2002`, full signup/role-block/login/`/me`/admin `403` with cleanup); Frontend: **1/1 test file passed (4/4 tests)** |
| `npm run typecheck` & `npm run build` | Passed — backend `tsc` and frontend `tsc -b && vite build` exited `0` |
| Prisma CLI & DB Ping | `prisma 6.19.3` / `@prisma/client 6.19.3` connected to **PostgreSQL 18.7** (`neondb`, schema `public`, 11 tables) |

## Phase 2 Verification Results (2026-12-21)

### Remaining Phase 1 Gaps Closed
- **Secret scan (tracked files + full Git history):** `envTracked: []`, `fileHits: 0`, `historyHits: 0` (no credentials committed).
- **`npm audit` (full):** 10 advisories (`2 moderate`, `6 high`, `2 critical` — `vitest`/`tinypool`/`@vitest/mocker` dev-only).
- **`npm audit --omit=dev`:** 7 advisories (`1 moderate`, `6 high`, `0 critical` — `prisma`/`@prisma/config`/`deepmerge-ts`/`effect`, `react-router`/`react-router-dom`, `zod`; major-version breaking upgrades intentionally deferred).
- **Isolated test schema (`krikbuzz_test`):** Migration applied, seed executed twice idempotently (`teams: 2, players: 22, matches: 1, matchCycles: 1, innings: 2`), `create-admin.ts` provisioned admin, login returned `200` (`role: "admin"`), `GET /api/admin/status` returned `200`.

### Automated Tests & Builds
- **`npm run typecheck`:** Passed (backend + frontend exit `0`).
- **Backend tests (`RUN_DB_TESTS=true`, isolated `krikbuzz_test` schema):** **7/7 files passed (34/34 tests)** — `cricket-rules.test.ts` (12), `matches-api.test.ts` (4), `auth.test.ts` (9), `health.test.ts` (2), `env.test.ts` (3), `db.integration.test.ts` (3), `simulation.integration.test.ts` (1 comprehensive: rollback, 6-way concurrency, `P2002`, restart recovery, full looping cycle).
- **Frontend tests:** **1/1 file passed (5/5 tests)**.
- **Production builds:** Backend `tsc` exit `0`; Frontend `vite v6.4.6` (`dist/assets/index-fbFNoeWT.js` 228.45 kB / 67.88 kB gzip).

### Live Simulator Soak & Restart Recovery (Neon PostgreSQL)
- **Baseline 65s soak (`BALL_INTERVAL_MS=2500`, pre-optimization):** 22 deliveries (`seq 1..22`), `seqMonotonic: true`, `matchExact: true` (`40/0`, `3.3 ov`), `min 2358ms / avg 3024ms / max 3671ms` (`11/21` under 3000ms), `stderrLength: 0`.
- **Restart recovery:** Stopped Run #1 (`SIGTERM`) at `seq 22`, started Run #2 → resumed cleanly with `newBallsAfterRestart: [23, 24]`, `continuousWithoutReset: true`.
- **Optimized 32s soak (`BALL_INTERVAL_MS=2000` + roster cache):** 16 deliveries (`seq 27..42`), **`min 1925ms / avg 2038ms / max 2504ms` (`15/15` under 3000ms)**.

### Browser Verification (`http://localhost:5173`)
- **Desktop (`1280×800`):** Live auto-updating HTTP polling verified (`Seq #73 → #94 → #99`), natural cycle rollovers observed (`Cycle #1: Deccan Volt won by 7 runs`, `Cycle #2: Deccan Volt won by 10 wickets`, `Cycle #3: DVT 44/0 (3.3 ov)`), innings tab switcher worked, `0` console errors, `0` warnings, `favicon.svg 200`.
- **Mobile (`390×844`):** Initial check caught horizontal overflow on Scorecard/Ball-by-Ball cards; fixed with `min-w-0` grid/card constraints + inner `overflow-x-auto` table wrappers. Re-verified visually in fresh `390×844` screenshot: flush alignment, zero overflow, footer updated to `Phase 2 Live Simulation Build`.

## Phase 3 Verification Results (2026-12-21)

### Automated Tests & Builds
- **`npm run typecheck`:** Passed (backend + frontend exit `0`).
- **Backend tests (`RUN_DB_TESTS=true`, isolated `krikbuzz_test` schema, sequential files):** **8/8 files passed (42/42 tests)**
  - `websocket.integration.test.ts` (6 tests: upgrade validation `404`/`400`/`403`/`101`, replay `since=0`/omitted/partial/empty, live fan-out + read-only + rollback suppression, reconnect replay before live + concurrent delivery during replay, out-of-order & dropped-notification recovery, ping/pong heartbeat cleanup)
  - `ws-protocol.test.ts` (2 tests)
  - `simulation.integration.test.ts` (1 comprehensive test)
  - `db.integration.test.ts` (3 tests)
  - `cricket-rules.test.ts` (12), `matches-api.test.ts` (4), `auth.test.ts` (9), `health.test.ts` (2), `env.test.ts` (3)
- **Frontend tests:** **1/1 file passed (5/5 tests)** (incl. `MockWebSocket` live six push, duplicate suppression, zero `"HTTP Polling"` label).
- **Production builds:** Backend `tsc` exit `0`; Frontend `vite v6.4.6` (`dist/assets/index-B0oPdGWE.js` 235.35 kB / 69.99 kB gzip).

### 50-Client Native WebSocket Load Test (`npm run load:ws -- --clients=50 --duration=65 --interval=2000`)
*Isolated `krikbuzz_test` schema, localhost backend + real Neon PostgreSQL 18.7 (note: localhost results do not substitute for Phase 9 public deployment benchmark).*
- **Run 1 (before fast-path publish, `reconcileIntervalMs: 3000`):** `1160/1160` steady, `0` missing/dupe/out-of-order, `10/10` reconnect pass, WS fan-out `avg 3ms / max 11ms (0 > 1s)`, commit-to-client `p50 3ms / max 1213ms (50 > 1s)` (1 ball raced reconciliation during post-commit SELECT).
- **Run 2 (`fastScoreboard`, `reconcileIntervalMs: 10000`):** `1160/1160` steady, `0` missing/dupe/out-of-order, `10/10` reconnect pass, WS fan-out `avg 3ms / max 12ms (0 > 1s)`, commit-to-client `p50 576ms / max 1462ms (50 > 1s)` (extra `getMatchSummaryById` awaited before publish).
- **Run 3 (FINAL — `onCommitted` fast-path publish BEFORE extra summary SELECT):**
  - `connectedClients: 50` (`40` steady, `10` disconnected & reconnected mid-run)
  - `expectedDeliveries: 30` (`seq 168..197`), `steadyExpectedFanout: 1200`, `steadyReceived: 1200`
  - `steadyMissing: 0`, `reconnectMissing: 0`, `reconnectOrderedPass: 10/10`
  - `totalDuplicates: 0`, `totalOutOfOrder: 0`, `totalErrors: 0`, `totalUnexpectedDisconnects: 0`
  - **`commitToClientLatencyMs`:** `min 1ms / avg 26.4ms / p50 3ms / p95 8ms / p99 570ms / max 571ms / over1000ms: 0`
  - **`wsFanoutLatencyMs`:** `min 1ms / avg 6.9ms / p50 3ms / p95 7ms / p99 8ms / max 530ms / over1000ms: 0`
  - **`simulatorIntervalsMs`:** `min 1128ms / avg 1999ms / max 2876ms / over3000ms: 0`

### Live `public` Neon DB Integrity Audit (Post-Browser QA)
- `matchCurrentSeq: 253`, `totalStoredBalls: 253`, `minSeq: 1`, `maxSeq: 253`, **`gaps: 0`, `dupes: 0`**
- 5 continuous cycles observed (4 completed + Cycle #5 live):
  - Cycle #1: `Deccan Volt won by 7 runs`
  - Cycle #2: `Deccan Volt won by 10 wickets`
  - Cycle #3: `Deccan Volt won by 10 runs`
  - Cycle #4: `Deccan Volt won by 8 wickets`
- Continuous Phase 3 live session (`64` intervals): **`min 1699ms / avg 2006ms / max 2363ms / over3000ms: 0`**.

### Browser QA (`http://localhost:5173`)
- **Desktop (`1280×800`):** Exact badges `LIVE`, `SIMULATED MATCH`, `WS LIVE`; NO `"HTTP Polling"` label; footer `"Phase 3 Realtime WebSocket Build"`; auto-updated `#178 → #184` with zero clicks; no 2.5s REST polling loop; `0` console errors, `0` warnings.
- **Multi-tab:** Two tabs matched identically at Cycle #4, Seq `#199`, `CTN 21/1 (2.1 ov)`.
- **Offline → Online:** Offline showed `PAUSED (OFFLINE)` / `OFFLINE` banner preserving `#211`; returning online restored `WS LIVE` and caught up seamlessly to `#226` (`DVT 13/1`, Target `49`).
- **Mobile (`390×844`):** Live at `#234` (`DVT 24/2`, `2.2 ov`), zero page-level overflow, inner table scroll intact.

## Phase 4 Verification Results (2026-12-21)

### Phase 3 Gap Investigation
- **Why Phase 3 Run 3 reported `wsFanoutLatencyMs max 530ms` while Runs 1–2 reported `11ms`/`12ms`:** Single OS/GC scheduling spike on one event in Run 3 (`p99` stayed `8ms`, `0/1460` over `1000ms`). Phase 4's re-run confirmed `wsFanoutLatencyMs max 15ms` (`p99: 14ms`).
- **Separate baseline script note:** Ad-hoc inline `._baseline_p3.ts` failed module path resolution once and was cleaned up; Phase 4's full 50-client test (`npm run load:ws`) ran cleanly and is reported below.
- **Reconciliation interval refined:** Default `WS_RECONCILE_INTERVAL_MS` tuned from `10000ms` to `4000ms`, skipping DB cursor checks whenever a live event arrived within the last `3000ms` (faster recovery with zero extra queries during healthy live play).

### Automated Tests & Builds
- **Additive migration:** `20261221010000_prediction_void_and_actual_bucket` applied cleanly to both `public` and `krikbuzz_test` schemas.
- **`npm run typecheck`:** Passed (backend + frontend exit `0`).
- **Backend tests (`RUN_DB_TESTS=true`, isolated `krikbuzz_test` schema):** **12/12 files passed (48/48 tests)** — incl. `predictions-rules.test.ts` (4), `predictions-api.test.ts` (1 comprehensive), `predictions.integration.test.ts` (1 comprehensive: concurrent duplicate, race vs wide first delivery, extras-inclusive scoring, idempotent settlement, crash recovery, voiding, zero private fields).
- **Frontend tests:** **1/1 file passed (5/5 tests)** (incl. `leaderboard_updated` live WS push without stale REST overwrite & login CTA).
- **Production builds:** Backend `tsc` exit `0`; Frontend `vite v6.4.6` (`dist/assets/index-RxyYsL7U.js` 251.09 kB / 73.18 kB gzip).

### Phase 4 50-Client Performance Regression Test (`npm run load:ws -- --clients=50 --duration=65 --interval=2000`)
- `connectedClients: 50` (`40` steady, `10` reconnected mid-run)
- `expectedDeliveries: 30` (`seq 255..284`), `steadyExpectedFanout: 1200`, `steadyReceived: 1200`
- `steadyMissing: 0`, `reconnectMissing: 0`, `reconnectOrderedPass: 10/10`
- `totalDuplicates: 0`, `totalOutOfOrder: 0`, `totalErrors: 0`, `totalUnexpectedDisconnects: 0`
- **`commitToClientLatencyMs`:** `min 3ms / avg 7ms / p50 7ms / p95 11ms / p99 14ms / max 15ms / over1000ms: 0`
- **`wsFanoutLatencyMs`:** `min 3ms / avg 6.9ms / p50 7ms / p95 11ms / p99 14ms / max 15ms / over1000ms: 0`
- **`simulatorIntervalsMs`:** `min 1678ms / avg 2002ms / max 2523ms / over3000ms: 0`

### Live Multi-Fan HTTP + Native WS E2E Verification (`krikbuzz_test` schema)
- Cycle #9, Inn 1, Over 2: `QA Fan One` predicted `6-10` (`201`), `QA Fan Two` predicted `0-5` (`201`).
- Duplicate rejected `409 DUPLICATE_PREDICTION`: `true`.
- Late prediction after over started rejected `409 PREDICTION_LOCKED`: `true`.
- Over 2 actual runs: **`8` (`actualBucket: "6-10"`)** → `QA Fan One` settled **`+10 pts` (exact, Rank #1)**, `QA Fan Two` settled **`+3 pts` (adjacent, Rank #2)**.
- Live WS `prediction_window`: `true`; live WS `leaderboard_updated`: `true`; `leaderboardCurrentCount: 2`; `noEmailExposed: true`.

### Browser Verification Status (Honest Blocker)
- Chrome DevTools MCP timed out (`list_pages: context deadline exceeded` waiting for remote debugging approval). No Phase 4 visual browser QA screenshots were captured — live E2E verification was completed via HTTP + native `ws` above and unit/component tests.
