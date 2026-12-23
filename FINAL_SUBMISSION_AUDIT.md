# FINAL SUBMISSION AUDIT — Krikbuzz Live

**Audit Date:** 2026-12-23  
**Project Root:** `c:\Users\adilm\Desktop\Krikbuzz-Live`  
**GitHub Repository:** `https://github.com/ManasiyaAdil/krikbuzz-live` *(public, `main`)*  
**Live Public URL:** `https://krikbuzz-live-0us3.onrender.com` *(Render Free, Singapore, commit `22cc700`)*  
**Audited Commit Base:** `22cc700`  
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
| **M1** | Auth & Roles (signup, login, bcrypt, JWT, fan/admin RBAC) | **PASS** | **PASS** | Public HTTPS verified: signup `201` (forced `role: "fan"`, no `passwordHash`), login `200`, `/me` `200`, `/admin/status` `403` for fan, unauth `401` across protected endpoints. |
| **M2** | Always-live demo simulator (`id: "demo"`), legal balls, extras, wickets, run rate, innings transitions, looping | **PASS** | **PARTIAL** | Public Render live: `seq 7253 → 7255` in `6.5s`, `3,026ms` avg across 22 balls (`Cycle #118–#119`, `7,268` persisted balls). Marked **PARTIAL** honestly on Render Free because service sleeps after `15 min` zero HTTP/WS traffic (resumes cleanly from `MAX(seq)` on wake). |
| **M3** | Native WebSocket, 50-client `<1s` fan-out & ordered reconnect replay | **PASS** | **PASS** | **Public 50-client WSS test (`wss://krikbuzz-live-0us3.onrender.com/ws`):** **`50/50` connected, `880/880` steady, `0` missing, `10/10` ordered reconnect, `0` dupes, `0` out-of-order, `0` errors, `0` unexpected closes, `~80ms` p95 fan-out spread** *(adjusting for `~400ms` local-vs-Render clock skew; `0 > 1s`)*. |
| **M4** | Atomic over prediction locking, duplicate prevention, race conditions, `10/3/0` scoring, live leaderboard | **PASS** | **PASS** | Public HTTPS verified: prediction `201` (Cycle `#118`, Over 3), auto-settled `+3 pts` live on leaderboard, zero `email`/`passwordHash` leaks. Full PostgreSQL race/voiding suite `43.3s` PASS. |
| **M5** | Realtime chat, rolling `5/10s` shared rate limit, Hinglish moderation, HTTP `422` | **PASS** | **PASS** | Public HTTPS verified: safe `201`, abusive Hinglish **`422 MODERATION_REJECTED`**, concurrent `5/10s → 429` (`Retry-After: 10`), `1× 503` fail-closed AI concurrency guard. *(Single-instance in-memory limiter on Render Free; Redis Lua verified separately on Upstash TLS.)* |
| **M6** | Async Gemini commentary, grounded `Ask the Match`, hallucination prevention & safe refusals | **PARTIAL** | **PARTIAL** | Public Render live: **`48/49` (`98.0%`) AI commentary** on latest 50 settled balls (`1,325/7,268` historical); `Ask the Match` grounded `200` (`177ms`) + World Cup/Kohli `refused`. Marked **PARTIAL** honestly due to dynamic Gemini free-tier daily quota (`~500 RPD`). |
| **M7** | Responsive UI (`1440/768/390/320px`), accessibility, console/network checks | **PASS** | **PASS** | Public Chrome HTTPS (`1440×900` & `390×844`): **`0` console errors/warnings, `0` HTTP `>= 400`, `WS LIVE` + `CHAT LIVE`, `1×` clean mount fetches**, `/login`, `/signup`, `/does-not-exist` PASS. Full 4-viewport matrix verified locally on same `index-TOXAX3i0.js` bundle. |
| **G1** | Two-instance Redis Pub/Sub fan-out & shared rate limiting | **PASS** | **N/A** | Verified live on Upstash Redis TLS (`25+25=50`, `0` mismatches, Lua `429`). `REDIS_ENABLED=false` on single-instance Render Free to stay within Upstash's `500K cmds/mo` cap. |
| **G2** | AI innings summary with 3 grounded highlights | **PASS** | **PASS** | Live Neon DB: **`174/235` (`74.0%`) AI** historical; **`6/6` (`100%`)** of latest summaries AI-generated. |
| **B1** | Wicket Web Push notifications & SSRF protection | **PARTIAL** | **PARTIAL** | VAPID public key live on Render HTTPS, SSRF URLs `400`, `Wicket Alerts` button rendered. Background push receive requires interactive browser opt-in. |
| **B2** | Installable PWA with offline scorecard | **PARTIAL** | **PARTIAL** | Public HTTPS serves `/manifest.webmanifest`, `/sw.js`, `icon-192.png`, `icon-512.png`, `maskable-512.png` (`200`). Interactive `beforeinstallprompt` install depends on browser eligibility. |
| **B3** | Voice `Ask the Match` | **UNVERIFIED** | **PARTIAL** | Mic button live over HTTPS. Speech-to-text requires interactive browser mic permission. |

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
1. **Render Free Sleep & Memory:** Render Free (`0.1 CPU`, `512 MB` RAM, V8 heap capped at `384 MB`) sleeps after `15 min` zero HTTP/WS traffic (~`1 min` cold start); simulator pauses while asleep and resumes cleanly from `MAX(seq)` on wake. Check **Render Dashboard → Metrics** for live RSS memory (not exposed publicly). No artificial keep-alive pingers added.
2. **Neon Free Compute Cap (`100 CU-hr/mo`):** Current DB is **`16.70 MB`** (`7,268` balls, **`710.09 B/ball`**). Storage fits under `1 GB` through Jan 31 (`~0.94 GB` worst-case if 24/7; lower when sleeping). Continuous 24/7 writes exceed `100 CU-hr/mo` in `~16.7 days`, though Render idle sleep lets Neon scale to zero after `5 min` idle.
3. **Interactive Browser-Permission Checks (`B1–B3`):** PWA `beforeinstallprompt` install, background Web Push receive, and live Voice Ask mic capture require interactive user permissions on HTTPS.
4. **Cold-Load Replay Latency:** `GET /api/matches/demo/balls?since=0` returns full lossless history (`7,268+` balls) without truncation.
5. **Minor Non-Blocking UX Polish:** Static `<title>` across routes; `/login` reachable while signed in; cumulative line chart relies on hover/ARIA rather than visible axis ticks; sticky mobile jump-nav lacks a right-edge fade affordance.
6. **Upstash Redis Password Reminder:** Rotate if ever shared prior to `.env.example` cleanup. (`REDIS_ENABLED=false` on Render Free uses `0` Upstash commands.)
7. **Competition Form:** Ready to submit manually using `https://github.com/ManasiyaAdil/krikbuzz-live`, `https://krikbuzz-live-0us3.onrender.com`, and the 3-line description in `docs/SUBMISSION_READY.md`. **Not submitted automatically.**
