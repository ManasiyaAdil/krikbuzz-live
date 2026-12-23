# FINAL SUBMISSION AUDIT — Krikbuzz Live

**Audit Date:** 2026-12-23  
**Project Root:** `c:\Users\adilm\Desktop\Krikbuzz-Live`  
**Audited Commit Base:** `2cc9b91`  
**Availability Target:** Through **31 January 2027** (39 days from audit date)

> **Status Legend:**  
> - **PASS** — Implemented and freshly verified with real runtime/test evidence locally.  
> - **PARTIAL** — Implemented and verified locally with a documented real-world quota, storage, or environmental constraint.  
> - **FAIL** — Broken or missing required behavior.  
> - **UNVERIFIED** — Implemented in code, but live verification was blocked by external approval, HTTPS deployment, or interactive browser permission.

---

## 1. Executive Summary Matrix (M1–M7, G1–G2, Bonus B1–B3)

| ID | Requirement | Local Status | Public / HTTPS Status | Evidence Summary |
|---|---|---|---|---|
| **M1** | Auth & Roles (signup, login, bcrypt, JWT, fan/admin RBAC) | **PASS** | UNVERIFIED | `auth.test.ts` (9) + `db.integration.test.ts` (3) passed on real Neon `krikbuzz_test`. Live unauthenticated calls to `/api/auth/me`, `/api/admin/status`, `/api/matches/demo/ai-metrics`, `/api/matches/demo/simulate`, `/api/matches/demo/predictions`, `/api/matches/demo/chat`, `/api/matches/demo/predictions/me` all returned **HTTP 401**. |
| **M2** | Always-live demo simulator (`id: "demo"`), legal balls, extras, wickets, run rate, innings transitions, looping | **PASS** | UNVERIFIED | `cricket-rules.test.ts` (12), `matches-api.test.ts` (4), `simulation.integration.test.ts` (1, 20.5s) passed against real PostgreSQL. Live server on port 4000 confirmed active (`Cycle #90`, `5,531` persisted balls). |
| **M3** | Native WebSocket, 50-client `<1s` fan-out & ordered reconnect replay | **PASS** | UNVERIFIED | Fresh **50-client load test** (`krikbuzz_test`): `40` steady + `10` reconnected, `seq 1360..1388` (`29` balls), **`1,160/1,160` steady deliveries**, **`0` missing**, **`10/10` ordered reconnect**, **`0` duplicates**, **`0` out-of-order**, **`wsFanoutLatency` avg `8.1ms` / p95 `10ms` / max `274ms`**, **`commitToClient` avg `27.1ms` / max `538ms`**, **`0 > 1s`**. `websocket.integration.test.ts` (6/6) passed. |
| **M4** | Atomic over prediction locking, duplicate prevention, race conditions, `10/3/0` scoring, live leaderboard | **PASS** | UNVERIFIED | `predictions-rules.test.ts` (4), `predictions-api.test.ts` (1), and **`predictions.integration.test.ts` (1/1 passed, 28.5s)** verified wide/no-ball races, concurrent duplicates, idempotent settlement, voiding, crash recovery, and cycle isolation against real PostgreSQL. Live leaderboard contains zero `email`/private fields. |
| **M5** | Realtime chat, rolling `5/10s` shared rate limit, Hinglish moderation, HTTP `422` | **PASS** | UNVERIFIED | `chat-moderation.test.ts` (10), `chat-api.test.ts` (4), `chat.integration.test.ts` (1), live **7/7 Gemini `gemini-3.5-flash-lite` + deterministic checks** (safe EN/Hinglish, EN criticism, Hinglish abuse, obfuscated abuse, prompt injection, subtle harassment) passed. Live **Upstash Redis TLS cross-instance Lua `5/10s`** limiter passed (`5× allowed=true`, 6th `allowed=false, retryAfter=10`). |
| **M6** | Async Gemini commentary, grounded `Ask the Match`, hallucination prevention & safe refusals | **PARTIAL** | UNVERIFIED | Live Gemini commentary call verified (`1,955ms`, factual, zero hallucinated shot directions). Fixed **Bug #1** (`"Who won the 2023 World Cup?"` misclassification). Real Neon DB **measured AI commentary coverage = `172 / 5,531` (`3.11%`)** (`5,112` fallback, `247` pending) due to honest daily free-tier budget ceiling. |
| **M7** | Responsive UI (`1440/768/390/320px`), accessibility, console/network checks | **UNVERIFIED** | UNVERIFIED | `tests/frontend/*` (**16/16 passed**) + production Vite build (`tsc -b && vite build`) passed. **Fresh browser-based QA at 1440/768/390/320px could NOT execute** because `mcp_chrome_devtools_list_pages` timed out waiting for Chrome remote debugging approval (`Allow remote debugging?`). |
| **G1** | Two-instance Redis Pub/Sub fan-out & shared rate limiting | **PASS** | UNVERIFIED | Live **Upstash Redis TLS** verified (`PONG 518ms`), cross-instance pub/sub fan-out (`audit-A` → `audit-B` received `ballSeq: 42`, `echoOnA: 0`), and shared Lua `5/10s` sliding window verified across two independent clients. Full 2-process `two-instance-redis-test.ts` skipped to avoid interrupting the running port `4000` instance (previously verified on `2cc9b91` parent commit). |
| **G2** | AI innings summary with 3 grounded highlights | **PASS** | UNVERIFIED | `commentary-and-grounding.test.ts` (7/7) passed. Real Neon DB contains **`179` innings summaries** (`134` AI = **`74.9%`**, `45` fallback). |
| **B1** | Wicket Web Push notifications & SSRF protection | **PARTIAL** | UNVERIFIED | VAPID public key live on `/api/push/vapid-public-key`. Fixed **Bug #2** (SSRF-blocked URLs previously returned `HTTP 500`, now return **`HTTP 400 INVALID_PUSH_ENDPOINT`** across all 5 test vectors). Actual background push delivery requires deployed HTTPS origin + browser opt-in. |
| **B2** | Installable PWA with offline scorecard | **PARTIAL** | UNVERIFIED | Live server serves `/manifest.webmanifest` (`200`), `/sw.js` (`200`, `Cache-Control: no-cache`), and `/` (`200`, `Cache-Control: no-cache`). `phase8.test.tsx` (3/3) verifies manifest, PNG icons, SW exclusions, and offline snapshot. Live install & offline reload require deployed HTTPS origin. |
| **B3** | Voice `Ask the Match` | **UNVERIFIED** | UNVERIFIED | Code & unsupported-browser fallback verified by `phase8.test.tsx` (3/3). Live mic speech-to-text requires interactive browser mic permission on HTTPS/localhost. |

---

## 2. Verified Bugs Found & Fixed During This Audit

### Bug #1 — `Ask the Match` Misclassified Out-of-Scope World Cup Questions
- **Severity:** Medium (Grounding / Hallucination Risk)
- **Evidence (Before Fix):** `POST /api/matches/demo/ask` with `{"question":"Who won the 2023 World Cup?"}` returned `HTTP 200` `source: "deterministic_db_facts"` with `"Cycle #90 is still in progress. The previous completed result (Cycle #89) was: Deccan Volt won by 32 runs"`.
- **Root Cause:** `UNSUPPORTED_DATA_RE` in `backend/src/services/ask.service.ts` only matched `"who will win the world cup"`, allowing `"who won"` to hit the `match_result` intent.
- **Fix:** Expanded `UNSUPPORTED_DATA_RE` to reject external tournaments, real-world teams, famous non-simulated players, and calendar years (`world cup`, `ipl`, `champions trophy`, `asia cup`, `ashes`, `olympics`, `fifa`, `kohli`, `rohit`, `dhoni`, `bumrah`, `babar`, `india`, `australia`, `england`, `pakistan`, `19xx`/`20xx`, etc.). Confirmed zero overlap with the 22 fictional seeded players.
- **Regression Test Added:** `tests/backend/ask-match.test.ts` (tests `"Who won the 2023 World Cup?"` and `"What was Kohli score in IPL?"`).

### Bug #2 — `/api/push/subscribe` Returned `HTTP 500` Instead of `HTTP 400` on SSRF Endpoints
- **Severity:** High (API Contract / Error Handling)
- **Evidence (Before Fix):** Live `POST /api/push/subscribe` with loopback (`http://127.0.0.1:4000/...`, `https://127.0.0.1:4000/...`), cloud metadata (`https://169.254.169.254/...`), RFC1918 (`https://10.0.0.1/...`), and credentialed URLs all returned **`HTTP 500 INTERNAL_ERROR`**.
- **Root Cause:** `PushNotificationService.subscribe()` in `backend/src/services/push.service.ts` threw a plain `new Error(check.reason)` with an ad-hoc `statusCode = 400` property, which `createErrorHandler` (`error instanceof AppError`) did not recognize.
- **Fix:** Replaced with `throw new AppError(400, check.reason, 'INVALID_PUSH_ENDPOINT')`.
- **Evidence (After Fix):** All 5 SSRF vectors verified against compiled `backend/dist` returning **`HTTP 400 INVALID_PUSH_ENDPOINT`**.
- **Regression Test Added:** `tests/backend/phase8-push-redis.test.ts`.

---

## 3. Automated Test & Verification Summary

| Suite / Check | Result | Details |
|---|---|---|
| `node scripts/check-secrets.cjs` | **PASS** | `164` tracked files scanned, **`0` leaks** |
| `git check-ignore -v backend/.env .env.local` | **PASS** | Both excluded in `.gitignore` |
| `npm run db:validate` | **PASS** | Prisma schema valid |
| `npm run typecheck` | **PASS** | Backend (`tsc --noEmit`) + Frontend (`tsc -b --noEmit`) — `0` errors |
| `npm run build` | **PASS** | Backend compiled + Vite production bundle built (`index.html`, lazy routes) |
| Backend Unit/API Tests (`vitest`) | **PASS** | **`13/13` files, `66/66` tests passed** |
| Frontend Unit/UI Tests (`vitest`) | **PASS** | **`4/4` files, `16/16` tests passed** |
| Isolated DB Integration (`krikbuzz_test`, `RUN_DB_TESTS=true`) | **PASS** | **`5/5` files, `12/12` tests passed** (`db` 3, `simulation` 1, `predictions` 1, `chat` 1, `websocket` 6) |
| 50-Client Native WS Load Test (`tests/load/ws-load-test.ts`) | **PASS** | `1,160/1,160` steady, `10/10` ordered reconnect, `0` dupes, `0` errors, `0 > 1s` |
| Live Upstash Redis TLS Probe | **PASS** | `PONG 518ms`, shared Lua `5/10s` `429` (`Retry-After: 10`), `A→B` pub/sub (`0` echo) |
| Live Gemini `gemini-3.5-flash-lite` Checks | **PASS** | `7/7` moderation cases + grounded ball commentary (`1,955ms`) |
| **Grand Total Automated Tests** | **PASS** | **`94 / 94` tests passed** |

> **Note on running server (port `4000`):** The already-running `PID 35568` process was **not** forcibly terminated; restart it to serve the newly compiled `backend/dist` containing Bugs #1 and #2 fixes.

---

## 4. Security & Dependency Audit

### Security Headers (Verified Live on `127.0.0.1:4000`)
- `content-security-policy`: `default-src 'self'; ... frame-ancestors 'self'; object-src 'none'; script-src 'self'; ...`
- `strict-transport-security`: `max-age=31536000; includeSubDomains`
- `x-content-type-options`: `nosniff`
- `x-frame-options`: `SAMEORIGIN`
- `Cache-Control: no-cache` on `/` and `/sw.js`

### `npm audit --omit=dev --audit-level=moderate` — **7 Advisories (1 Moderate, 6 High)**
| Package | Severity | Exposure Assessment | Recommended Action |
|---|---|---|---|
| `deepmerge-ts <8.0.0` (via `@prisma/config` → `prisma`) | High | Build/CLI dev-time path (not exposed to untrusted HTTP requests). | Keep Prisma pinned for stability; upgrade during planned maintenance window. |
| `effect <=3.22.0` (via `@prisma/config` → `prisma`) | High | Build/CLI transitive dep (not runtime request path). | Upgrade Prisma / run non-breaking `npm audit fix` when testing migrations. |
| `react-router` / `react-router-dom@6.30.0` | High | Client SPA only (no SSR hydration); open-redirect / ReDoS advisories. App uses simple static routes (`/`, `/login`, `/signup`, `/profile`, `/admin`). | Major upgrade to v7 (`--force`) intentionally **not** run blindly before submission; validate redirect targets strictly as relative paths. |
| `zod@3.24.2` | High | Runtime request validator. App enforces explicit `.max(...)` bounds on all strings/arrays (e.g., chat `<=500`, ask `<=300`, push URL `<=1500`). | Major upgrade to Zod v4 intentionally **not** run blindly before submission. |

*(No secrets leaked or committed; `backend/.env` and `.env.local` remain gitignored.)*

---

## 5. Real Storage, Compute & Provider Projections (Through Jan 31, 2027)

Measured directly against the live Neon PostgreSQL database (`2026-12-23`):
- **Current DB Size:** **`15 MB` (`16,105,472` bytes)**
- **`balls` table:** **`5,531` rows = `3,984 kB` (`737.6 bytes/ball` incl. indexes)**
- **`innings_summaries`:** `179` rows (`256 kB`) — `134` AI (**`74.9%`**), `45` fallback
- **`innings`:** `180` rows (`216 kB`) | **`match_cycles`:** `90` rows (`120 kB`)
- **AI Commentary Coverage:** **`172 / 5,531` (`3.11%`)** AI, `5,112` fallback, `247` pending
- **39-Day Projection (2026-12-23 → 2027-01-31 at 2s/ball):**
  - **`1,684,800` new balls** × `737.6 B` = **`~1,185.1 MB` (`~1.16 GB`)** for `balls` alone (**`~1.25–1.35 GB` total DB**)
  - **Exceeds Neon Free Tier (`512 MB`)** — requires either upgrading to a paid Neon tier, increasing `BALL_INTERVAL_MS` (e.g. `6s–10s`), or an approved rolling retention/archival policy before public 24/7 operation.
- **24/7 Gemini Free-Tier Quota Reality:**
  - At `2s/ball` (`43,200` balls/day), even micro-batched at `6` balls/call = `~7,200` requests/day, far above typical free-tier Gemini daily request caps — which is why live AI coverage sits honestly at `3.11%` with deterministic fallback.

---

## 6. Remaining Limitations & Deployment Blockers
1. **Browser E2E Visual Audit (1440/768/390/320px):** Timed out connecting to Chrome DevTools MCP (`Allow remote debugging?` dialog not confirmed). Re-run after approving Chrome remote debugging or inspect screenshots manually.
2. **Public Deployment (Pending User Approval):** No public HTTPS/WSS origin is deployed yet. Always-on Singapore Node.js host + Neon storage tier decision + public HTTPS/WSS 50-client re-benchmark required before submission.
3. **HTTPS-Dependent Bonus Verification:** Live Web Push delivery (`B1`), PWA install & offline launch (`B2`), and live mic Voice Ask (`B3`) require a deployed HTTPS origin and interactive browser permissions.
4. **Live Server Restart Needed:** Restart the local `node` server on port `4000` (`PID 35568`) so it runs the newly built `backend/dist` with Bug #1 and Bug #2 fixes.
5. **Rotate Upstash Redis Password (Reminder):** Recommended if credentials were ever shared prior to `.env.example` cleanup.
