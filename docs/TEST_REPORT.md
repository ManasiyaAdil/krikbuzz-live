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
