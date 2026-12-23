# FINAL SUBMISSION AUDIT — Krikbuzz Live

**Audit Date:** 2026-12-23  
**Project Root:** `c:\Users\adilm\Desktop\Krikbuzz-Live`  
**Audited Commit Base:** `720d94e` (plus pre-submission fixes in this commit)  
**Availability Target:** Through **31 January 2027** (39 days from audit date)

> **Status Legend:**  
> - **PASS** — Implemented and freshly verified with real runtime/test evidence locally.  
> - **PARTIAL** — Implemented and verified locally with a documented real-world quota, storage, compute, or environmental constraint.  
> - **FAIL** — Broken or missing required behavior.  
> - **UNVERIFIED** — Implemented in code, but live verification was blocked by external approval, HTTPS deployment, or interactive browser permission.

---

## 1. Executive Summary Matrix (M1–M7, G1–G2, Bonus B1–B3)

| ID | Requirement | Local Status | Public / HTTPS Status | Evidence Summary |
|---|---|---|---|---|
| **M1** | Auth & Roles (signup, login, bcrypt, JWT, fan/admin RBAC) | **PASS** | UNVERIFIED | `auth.test.ts` (9) + `db.integration.test.ts` (3) passed on real Neon `krikbuzz_test`. Live unauthenticated `GET /api/matches/demo/ai-metrics` returned **HTTP 401** (plus prior verified 401s on `/api/auth/me`, `/api/admin/status`, simulate, predictions, chat). |
| **M2** | Always-live demo simulator (`id: "demo"`), legal balls, extras, wickets, run rate, innings transitions, looping | **PASS** | UNVERIFIED | `cricket-rules.test.ts` (12), `matches-api.test.ts` (4), `simulation.integration.test.ts` (1, 37.65s solo) passed on real PostgreSQL. Rebuilt live server on port `4000` confirmed `BALL_INTERVAL_MS=3000`, measuring **`3,047ms` avg live delivery interval** over 77 newly persisted balls (`Cycle #99`, `6,109+` balls). |
| **M3** | Native WebSocket, 50-client `<1s` fan-out & ordered reconnect replay | **PASS** | UNVERIFIED | Fresh **50-client load test at `3000ms` cadence** (`krikbuzz_test`, `seq 1449..1468`): `40` steady + `10` reconnected, **`800/800` steady deliveries**, **`0` missing**, **`10/10` ordered reconnect**, **`0` duplicates**, **`0` out-of-order**, **`0` errors**, **`wsFanoutLatency` avg `6.3ms` / p95 `10ms` / max `12ms`**, **`commitToClient` avg `6.5ms` / max `12ms`**, **`0 > 1s`**. `websocket.integration.test.ts` (6/6) passed. |
| **M4** | Atomic over prediction locking, duplicate prevention, race conditions, `10/3/0` scoring, live leaderboard | **PASS** | UNVERIFIED | `predictions-rules.test.ts` (4), `predictions-api.test.ts` (1), and **`predictions.integration.test.ts` (1/1 passed, 43.3s)** verified wide/no-ball races, concurrent duplicates, idempotent settlement, voiding, crash recovery, and cycle isolation against real PostgreSQL. |
| **M5** | Realtime chat, rolling `5/10s` shared rate limit, Hinglish moderation, HTTP `422` | **PASS** | UNVERIFIED | `chat-moderation.test.ts` (10), `chat-api.test.ts` (4), `chat.integration.test.ts` (1, 8.5s), live **7/7 Gemini `gemini-3.5-flash-lite` + deterministic checks** passed. Live **Upstash Redis TLS cross-instance Lua `5/10s`** limiter verified (`5× allowed=true`, 6th `allowed=false, retryAfter=10`). |
| **M6** | Async Gemini commentary, grounded `Ask the Match`, hallucination prevention & safe refusals | **PARTIAL** | UNVERIFIED | Live restarted server measured **`66/69` (`95.7%`) AI commentary coverage** on newly settled balls (`8` pending in accumulating batch; `3` fallbacks cleanly rejected by grounding validator for missing wicket mention). Live `POST /api/matches/demo/ask` refused both `"Who won the 2023 World Cup?"` and `"What was Kohli score in IPL?"` (`source: "refused"`). Marked **PARTIAL** honestly because 24/7 sustained coverage on a free-tier `~500 RPD` cap still requires deterministic fallback after budget exhaustion (`~13.9%–20.8%` sustainable 24/7 coverage; see §5). |
| **M7** | Responsive UI (`1440/768/390/320px`), accessibility, console/network checks | **PASS** | UNVERIFIED | Real Chrome DevTools QA completed across `/`, `/login`, `/signup`, `/profile`, `/admin`, `/does-not-exist` at `1440×900`, `768×1024`, `390×844`, and `320×720`. **`0` console errors/warnings, `0` HTTP `>= 400`, `0` WS errors.** Live `WS LIVE` + `CHAT LIVE`, animations, signup/login/logout/admin-block, prediction lock+settlement (`+3 pts`), leaderboard, chat, Ask AI (grounded + World Cup refusal), skip-link focus, and ARIA verified. Fixed 4 UI/sync polish items and re-verified on `index-TOXAX3i0.js` (see §2b). |
| **G1** | Two-instance Redis Pub/Sub fan-out & shared rate limiting | **PASS** | UNVERIFIED | Live **Upstash Redis TLS** verified (`PONG 518ms`), cross-instance pub/sub fan-out (`audit-A` → `audit-B` received `ballSeq: 42`, `echoOnA: 0`), and shared Lua `5/10s` sliding window verified across two independent clients. |
| **G2** | AI innings summary with 3 grounded highlights | **PASS** | UNVERIFIED | `commentary-and-grounding.test.ts` (7/7) passed. Real Neon DB contains **`197` innings summaries** (`145` AI = **`73.6%`**, `52` fallback). |
| **B1** | Wicket Web Push notifications & SSRF protection | **PARTIAL** | UNVERIFIED | VAPID public key configured on live server. Fixed **Bug #2** verified live on port `4000`: all 5 SSRF test vectors return **`HTTP 400 INVALID_PUSH_ENDPOINT`**. Actual background push delivery requires deployed HTTPS origin + browser opt-in. |
| **B2** | Installable PWA with offline scorecard | **PARTIAL** | UNVERIFIED | Live server serves `/manifest.webmanifest` (`200`), `/sw.js` (`200`, `Cache-Control: no-cache`), and `/` (`200`, `Cache-Control: no-cache`). `phase8.test.tsx` (3/3) passed. Live install & offline reload require deployed HTTPS origin. |
| **B3** | Voice `Ask the Match` | **UNVERIFIED** | UNVERIFIED | Code & unsupported-browser fallback verified by `phase8.test.tsx` (3/3). Live mic speech-to-text requires interactive browser mic permission on HTTPS/localhost. |

---

## 2. Pre-Submission Fixes Applied

### Prior Fixes (Committed in `720d94e`, Now Verified Live on Port `4000`)
- **Bug #1 (`Ask the Match` Out-of-Scope Refusal):** Expanded `UNSUPPORTED_DATA_RE` in `backend/src/services/ask.service.ts` to reject external tournaments, real-world teams, famous non-simulated players, and calendar years. **Verified live on port `4000`:**
  - `"Who won the 2023 World Cup?"` → `HTTP 200`, `source: "refused"`
  - `"What was Kohli score in IPL?"` → `HTTP 200`, `source: "refused"`
- **Bug #2 (`/api/push/subscribe` SSRF HTTP Status):** Replaced ad-hoc `new Error()` with `throw new AppError(400, check.reason, 'INVALID_PUSH_ENDPOINT')` in `backend/src/services/push.service.ts`. **Verified live on port `4000`:**
  - `https://127.0.0.1:4000/hook` → `400 INVALID_PUSH_ENDPOINT`
  - `http://127.0.0.1:4000/hook` → `400 INVALID_PUSH_ENDPOINT`
  - `https://169.254.169.254/latest/meta-data/` → `400 INVALID_PUSH_ENDPOINT`
  - `https://10.0.0.1/hook` → `400 INVALID_PUSH_ENDPOINT`
  - `https://user:pass@fcm.googleapis.com/fcm/send/abc` → `400 INVALID_PUSH_ENDPOINT`

### New Fixes (This Update)
- **3000ms Mandatory Cadence Default:** Updated `BALL_INTERVAL_MS` default from `2000` → `3000` in `backend/src/config/env.ts`, `.env.example`, `backend/.env` (gitignored), and `tests/backend/env.test.ts`.
- **AI Commentary Batching, Recovery & Retry Optimization:**
  - `backend/src/config/env.ts` & `.env.example`: `AI_COMMENTARY_BATCH_SIZE` `6` → `12`, `AI_COMMENTARY_BATCH_WAIT_MS` `4000` → `24000`, `AI_COMMENTARY_MAX_REQUESTS_PER_DAY` `500` → `1000`, `AI_COMMENTARY_MAX_QUEUE` `60` → `120`.
  - `backend/src/ai/gemini.provider.ts`: Scaled `maxOutputTokens` (`Math.min(1800, 95 * batch.length)`) and `timeoutMs` (`batch.length > 6 ? 12000 : 9000`) for larger batches.
  - `backend/src/services/commentary.service.ts`: Increased startup recovery `recoverPendingCommentary(matchId, maxRows = 36)`, added batch telemetry (`batchSize`, `batchWaitMs`, `batchesSent`, `avgBatchSize`, `lastError`), and added a single bounded retry (`450ms`) strictly for transient errors (`AI_UNAVAILABLE`, `AI_TIMEOUT`, `AI_CONCURRENCY_LIMIT`) — never retrying `AI_QUOTA_EXCEEDED`, `AI_AUTH_ERROR`, or `AI_NOT_CONFIGURED`.
- **UI Polish & Accessibility (`frontend/src/pages/HomePage.tsx`):** Upgraded ball-feed metadata & commentary source badges from `text-[10px]` / `text-[9px]` and `text-stadium-muted/75` to `text-[11px]` and `text-stadium-muted` (WCAG AA contrast ~6.2:1 on `#111827`).
- **Live Server Restart:** Cleanly stopped stale `PID 35568` and started freshly compiled `backend/dist/server.js` on port `4000` in single-origin production mode (`NODE_ENV=production`, `CORS_ORIGINS=http://127.0.0.1:4000,http://localhost:4000,http://localhost:5173`, `ballIntervalMs: 3000`, `gemini-3.5-flash-lite`, `pushConfigured: true`). *(Note: running in `NODE_ENV=development` skips mounting `frontend/dist` and causes `CORS_ORIGINS` to reject `:4000` WebSocket upgrades with `403`.)*

### 2b. Browser-Based QA Fixes (`index-TOXAX3i0.js` — Re-Verified Live)
- **`AskMatchPanel.tsx` (`320×720` header squeeze):** Added `flex-wrap` so `"Ask the Match"` stays on 1 line with `GROUNDED AI` cleanly underneath (**re-verified in live `320×720` screenshot**).
- **`PredictionPanel.tsx` (duplicate confirmation boxes):** Unified stacked blue/green banners after submission into a single clear confirmation card.
- **`ScorecardPanel.tsx` (sync expectation clarity):** Updated subtitle to `"Cycle #X · Syncs at each over end & wicket"` to accurately reflect the intentional DB-load-saving refresh cadence (**re-verified live**).
- **`useMatchWebSocket.ts` (duplicate mount refetches):** Added `hasConnectedOnceRef` so the initial `replay_complete` no longer re-triggers `chat`, `summaries`, `leaderboard`, and `predictions/window` fetches (**re-verified live: every endpoint fetched exactly `1×` on cold load**).
- **`LoginPage.tsx` & `SignupPage.tsx` (mobile alignment hardening):** Added `w-full min-w-0 justify-center`. Pixel inspection of the `390×844` `/login` capture (`375px` PNG width) confirmed the card renders identically at `x=16..373` (`358px` = `390 − 32px`, exact `16px` left/right margins; the rightmost `15px` was clipped by the classic Windows scrollbar in CDP `fullPage` capture).
- **Cleanup:** Deleted temporary QA fan `qa-audit-browser@krikbuzz-qa.local` (`1` chat message, `1` prediction) from PostgreSQL after verification.

### 2c. Key Browser QA Screenshots Captured
- Desktop `/` (`1440×900`): `.../8b81e47d-67ad-4378-8a35-881cc97898ab/.system_generated/steps/100/media_0.png` & `steps/101/media_0.png`
- Desktop `/` authenticated (`1440×900`): `.../steps/285/media_0.png` | Skip-link focus: `.../steps/323/media_0.png`
- Tablet `/` (`768×1024`, `FOUR!` flash): `.../steps/110/media_0.png` & `steps/111/media_0.png`
- Mobile `/` (`390×844` clean): `.../steps/163/media_0.png`
- Small Mobile `/` (`320×720` post-fix re-verified): `.../steps/357/media_0.png`
- `/login` (`1440×900` & `390×844`): `.../steps/225/media_0.png` & `steps/368/media_0.png`
- `/signup` (`1440×900` & `390×844`): `.../steps/240/media_0.png` & `steps/338/media_0.png`
- `/profile` (`1440×900`): `.../steps/254/media_0.png` | `/admin` fan-blocked: `.../steps/264/media_0.png` | 404: `.../steps/234/media_0.png`

---

## 3. Automated Test & Verification Summary

| Suite / Check | Result | Details |
|---|---|---|
| `node scripts/check-secrets.cjs` | **PASS** | `165` tracked files scanned, **`0` leaks** |
| `git check-ignore -v backend/.env .env.local` | **PASS** | Both excluded in `.gitignore` |
| `npm run typecheck` | **PASS** | Backend (`tsc --noEmit`) + Frontend (`tsc -b --noEmit`) — `0` errors |
| `npm run build` | **PASS** | Backend compiled + Vite production bundle built (`5.43s`, `dist/index.html`) |
| Backend Unit/API Tests (`vitest`) | **PASS** | **`13/13` files, `66/66` tests passed** (incl. updated `env.test.ts` & `commentary-and-grounding.test.ts`) |
| Frontend Unit/UI Tests (`vitest`) | **PASS** | **`4/4` files, `16/16` tests passed** |
| Isolated DB Integration (`krikbuzz_test`, `RUN_DB_TESTS=true`) | **PASS** | **`5/5` files, `12/12` tests passed** (`db` 3, `chat` 1, `websocket` 6, `predictions` 1 [43.3s], `simulation` 1 [37.65s solo; initial parallel batch exceeded 40-step chase cap due to concurrent writes on shared `demo` match row]) |
| 50-Client Native WS Load Test (`3000ms` cadence) | **PASS** | Invoked `tsx.cmd ../tests/load/ws-load-test.ts --clients=50 --interval=3000 --duration=60` (note: `npm run load:ws -- ...` strips `--interval` through `npm -w backend exec`). **`800/800` steady, `10/10` ordered reconnect, `0` dupes, `0` errors, avg fan-out `6.3ms`, max `12ms`, `0 > 1s`, avg interval `2,936ms` (min `1,738ms`, max `3,733ms`)**. |
| Live Restarted Server Smoke & AI Coverage | **PASS** | `health 200`, `ask` refusals `200 refused`, 5× SSRF `400 INVALID_PUSH_ENDPOINT`, `ai-metrics` unauth `401`, **`66/69` (`95.7%`) AI commentary** on settled new balls, **`3,047ms` avg live interval**. |
| Live Upstash Redis TLS Probe | **PASS** | Prior audit probe: `PONG 518ms`, shared Lua `5/10s` `429`, `A→B` pub/sub (`0` echo). |
| Live Gemini `gemini-3.5-flash-lite` Checks | **PASS** | Prior audit probe: `7/7` moderation cases + grounded ball commentary. |
| **Grand Total Automated Tests** | **PASS** | **`94 / 94` tests passed** |

---

## 4. Security, Accessibility & Dependency Audit

### Static Accessibility & Responsive Review (`frontend/src`)
- Verified skip link (`Skip to main content` → `#main-content`), global `:focus-visible` outline (`#b9f227`), `@media (prefers-reduced-motion: reduce)`, semantic `<header>`, `<nav>`, `<main>`, `sr-only` input labels, `aria-live="polite"`, `role="status"`, `min-w-0 max-w-full overflow-hidden` containers, and `overflow-x-auto` data tables (`min-w-[440px]` / `min-w-[400px]` safely inside scrollable wrappers).
- Polished `HomePage.tsx` ball-feed metadata and commentary source tags to `text-[11px]` with full `text-stadium-muted` contrast.
- Fixed remaining `npm audit fix --omit=dev` side effect by restoring `package-lock.json` and running clean `npm install` (devDependencies restored, `typecheck` & `build` green).

### `npm audit` — **12 Advisories Total (`7` prod: 1 moderate, 6 high; `5` dev-only)**
| Package | Scope | Severity | Exposure Assessment & Mitigation |
|---|---|---|---|
| `deepmerge-ts <8.0.0` (via `@prisma/config` → `prisma`) | Prod/CLI | High | Build/CLI dev-time path (not exposed to untrusted HTTP requests). Keep Prisma pinned to avoid migration breakage. |
| `effect <=3.22.0` (via `@prisma/config` → `prisma`) | Prod/CLI | High | Build/CLI transitive dep (not runtime request path). Upgrade during planned maintenance. |
| `react-router` / `react-router-dom@6.30.0` | Prod | High | Client SPA only (no SSR hydration); open-redirect / ReDoS advisories. Uses static routes (`/`, `/login`, `/signup`, `/profile`, `/admin`). Breaking v7 upgrade (`--force`) intentionally **not** applied pre-submission. |
| `zod@3.24.2` | Prod | High | Runtime request validator. Mitigated by explicit `.max(...)` bounds on all user strings/arrays. Breaking v4 upgrade (`--force`) intentionally **not** applied pre-submission. |
| `vitest`, `@vitest/mocker`, `tinypool`, `parse5`, `jsdom` | Dev-only | Mod/High/Crit | Test runner only; never bundled into production build or executed on server. Breaking v5/v29 upgrades intentionally **not** applied pre-submission. |

*(Zero secrets leaked or committed; `backend/.env` and `.env.local` remain gitignored.)*

---

## 5. Recalculated Storage, Compute & Provider Projections (Through Jan 31, 2027)

Measured directly against the live Neon PostgreSQL database (`2026-12-23T14:06:38Z`):
- **Current DB Size:** **`15.80 MB` (`16,572,416` bytes)**
- **`balls` table:** **`6,109` rows = `4,382,720` bytes** (heap `2.57 MB`, index `1.57 MB`) = **`717.42 B/ball` incl. indexes**
- **`innings_summaries`:** `197` rows (`270,336` B, **`1,372 B/row`**) — `145` AI (**`73.6%`**), `52` fallback
- **`innings`:** `198` rows (`229,376` B, **`1,158 B/row`**) | **`match_cycles`:** `99` rows (`131,072` B, **`1,324 B/row`**)
- **Historical AI Commentary Coverage:** **`219 / 6,109` (`3.58%`)** (`5,669` fallback, `221` pending)
- **Post-Batching Active-Window AI Coverage (`14:05:34Z → 14:09:28Z`):** **`66 / 69` (`95.7%`)** settled new balls

### 39-Day Projection (2026-12-23 → 2027-01-31 at `3000ms`/ball — No Ball History Deleted)
- **Ball rate:** `86,400 / 3` = **`28,800` balls/day** (**`33.3%` lower** than `2000ms` cadence)
- **New balls over 39 days:** **`1,123,200` balls**
- **`balls` growth:** `1,123,200 × 717.42 B` = **`~768.5 MiB`** (`~805.8 MB`)
- **Related lifecycle tables (`~18,200` cycles @ `61.7` balls/cycle):** `~48 MiB` (`innings_summaries`) + `~40 MiB` (`innings`) + `~23 MiB` (`match_cycles`) ≈ **`~111 MiB`**
- **Projected Total DB Size (Jan 31, 2027):** `15.8 + 768.5 + 111` ≈ **`~895 MiB` (`~0.94 GB`)** *(before active fan chat/predictions growth)*

### Current Provider Limits Reality Check
1. **Neon PostgreSQL Free Tier** (per current `neon.com` limits):
   - **Storage:** **`1 GB` per project** (increased from `0.5 GB` / `512 MB`). Our `~0.94 GB` projection **fits**, though with narrow `~6%–10%` headroom.
   - **Compute:** **`100 CU-hours/month`** per project (scales up to 2 CU, auto-suspends after 5 min idle). **CRITICAL:** An always-on `3000ms` simulator prevents scale-to-zero and consumes **`~180–186 CU-hours/month`** at `0.25 CU` minimum (`24h × 30–31 days × 0.25`), **exceeding the Free Tier compute cap** after ~16.7 days/month.
   - **Paid Launch Option (for approval later, not purchased):** `$0.106/CU-hour` compute (`~$19/mo` continuous `0.25 CU`), `$0.35/GB-month` storage, `500 GB` egress included.
2. **Gemini API Free Tier (`gemini-3.5-flash-lite`):**
   - Dynamic per Google AI Studio project; typical baseline **`~15 RPM` / `~500 RPD`**.
   - At `3000ms`/ball (`28,800` balls/day) with `batchSize=12` and `batchWaitMs=24000` (fires ~8 balls/batch every 24s; up to 12 during recovery bursts):
     - Full 24/7 AI coverage would require **`2,400–3,600` RPD**.
     - On a `500 RPD` free tier: **`4,000–6,000` AI balls/day** = **`13.9%–20.8%`** sustainable 24/7 coverage (**4.5×–6.7× improvement** over `3.11%`).
     - At configured `AI_COMMENTARY_MAX_REQUESTS_PER_DAY=1000` (if project quota allows): **`27.8%–41.7%`** sustained 24/7 coverage. Deterministic fallback seamlessly covers the remainder with zero hallucinations.

---

## 6. Remaining Limitations & Submission Steps
1. **Cold-Load Replay Latency:** `GET /api/matches/demo/balls?since=0` took `~7.5s` in dev logging with `6,177+` balls because the lossless replay contract deliberately returns ascending full history without truncation. Consider a dedicated recent-window bootstrap endpoint later if cold loads grow slower (without altering `since=<seq>` replay).
2. **Minor Non-Blocking UX Polish:** Static `<title>` across routes; `/login` reachable while signed in; cumulative line chart relies on hover/ARIA rather than visible axis ticks; sticky mobile jump-nav lacks a right-edge fade affordance; prediction button label can briefly race an over boundary (server locks authoritatively and UI refreshes cleanly).
3. **Neon Free Compute Cap (`100 CU-hr/mo`):** Storage now fits inside `1 GB`, but continuous 24/7 `3s` writes exceed Free Tier compute hours (`~180–186 CU-hr/mo`). Decide on Neon Launch plan (or pause schedule) before public 24/7 launch.
4. **Public HTTPS/WSS Deployment (Pending Approval):** Deploy to an always-on Singapore Node.js host with `NODE_ENV=production`, `REDIS_ENABLED=true`, and exact public origin in `CORS_ORIGINS`, then re-run 50-client WS load test and verify `B1` (Web Push), `B2` (PWA install/offline), and `B3` (Voice Ask) over HTTPS.
5. **Rotate Upstash Redis Password (Reminder):** Recommended if credentials were ever shared prior to `.env.example` cleanup.
6. **Minor Repo Note:** `npm run load:ws -- --interval=3000` does not forward flags through `npm -w backend exec`; invoke `tsx.cmd ../tests/load/ws-load-test.ts --clients=50 --interval=3000 --duration=60` directly from `backend/` until script wrapper is updated.
