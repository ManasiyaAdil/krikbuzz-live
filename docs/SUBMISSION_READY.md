# Submission Package — Krikbuzz Live (Public HTTPS/WSS Verified)

> **Note:** Competition form has **NOT** been submitted automatically. All metrics below were measured directly against the live public deployment on **2026-12-23**.

- **GitHub Repository URL:** `https://github.com/ManasiyaAdil/krikbuzz-live` *(public, `main` branch, 36+ genuine commits)*
- **Public Live Website URL:** `https://krikbuzz-live-0us3.onrender.com` *(Render Free, Singapore, commit `22cc700`)*
- **Backend API URL:** `https://krikbuzz-live-0us3.onrender.com/api` *(same origin)*
- **WebSocket URL:** `wss://krikbuzz-live-0us3.onrender.com/ws?matchId=demo&since=0` *(same origin)*

## Three-Line Project Description (Ready for Submission Form)
Krikbuzz Live is a mobile-first, real-time simulated cricket match centre built with React, Express, PostgreSQL, native WebSockets, and Gemini AI. It delivers lossless sequence-ordered reconnect replay, row-locked over predictions with live leaderboards, and Hinglish-aware AI-moderated fan chat. Grounded Ask the Match Q&A, micro-batched AI ball commentary, and three-highlight innings summaries enforce strict factual validation with seamless deterministic fallbacks.

## Public Deployment Status Snapshot (2026-12-23)

| Requirement | Local | Public HTTPS/WSS (`onrender.com`) | Key Measured Evidence |
|---|---|---|---|
| **M1** Auth & RBAC | PASS | **PASS** | Signup `201` (forced `role: "fan"`, no `passwordHash`), login `200`, `/me` `200`, `/admin/status` `403` for fan, unauth `401` |
| **M2** Always-live simulator | PASS | **PARTIAL** *(sleeps on Render Free idle)* | Live `seq 7253 → 7255` in `6.5s`, Cycle `#118–#119`, **`3,026ms` avg** interval across 22 balls; pauses after `15 min` zero traffic, resumes cleanly from `MAX(seq)` on wake |
| **M3** 50-client WSS & replay | PASS | **PASS** | **`50/50` connected**, **`880/880` steady**, `0` missing, **`10/10` ordered reconnect**, `0` dupes/out-of-order/errors/closes, **`~80ms` p95** fan-out spread (`0 > 1s`) |
| **M4** Predictions & leaderboard | PASS | **PASS** | Prediction `201` (Cycle `#118`, Over 3), auto-settled `+3 pts` live on leaderboard, zero `email`/`passwordHash` leaks |
| **M5** Chat, moderation & `5/10s` | PASS | **PASS** *(single-instance)* | Safe `201`, Hinglish abuse **`422 MODERATION_REJECTED`**, concurrent `5/10s → 429` (`Retry-After: 10`), `1× 503` fail-closed AI concurrency cap |
| **M6** AI commentary & Ask Q&A | PARTIAL | **PARTIAL** *(daily quota)* | **`48/49` (`98.0%`)** AI commentary on latest 50 balls (`1,325/7,268` total); `Ask the Match` grounded `200` (`177ms`) + World Cup/Kohli `refused` |
| **M7** Responsive UI & a11y | PASS | **PASS** | Real Chrome `1440×900` & `390×844`: **`0` console errors/warnings**, **`0` HTTP `>= 400`**, `WS LIVE`/`CHAT LIVE`, `1×` clean mount fetches |
| **G1** Multi-instance Redis | PASS | **N/A** *(1 instance on Free)* | Verified earlier via live Upstash TLS (`25+25=50`, `0` mismatches); `REDIS_ENABLED=false` on Render Free to stay under Upstash `500K/mo` |
| **G2** AI innings summary | PASS | **PASS** | **`174/235` (`74.0%`) AI** historical; **`6/6` (`100%`)** of latest summaries AI-generated |
| **B1** Wicket Web Push | PARTIAL | **PARTIAL** | VAPID public key live, SSRF URLs `400`, `Wicket Alerts` button live; actual background push awaits browser opt-in |
| **B2** PWA + offline scorecard | PARTIAL | **PARTIAL** | `/manifest.webmanifest`, `/sw.js`, `icon-192.png`, `icon-512.png`, `maskable-512.png` all `200`; install click depends on browser eligibility |
| **B3** Voice Ask the Match | UNVERIFIED | **PARTIAL** | Mic button live over HTTPS; actual speech-to-text requires interactive browser mic permission |

## Honest Zero-Cost Hosting & Quota Summary (Strictly `$0.00` Out-of-Pocket)
- **Render Free (`plan: free`, Singapore):** `0.1 CPU`, `512 MB` RAM (Node V8 capped at `384 MB`), `750 hrs/mo` (`31.25 days`), **spins down after `15 min` zero HTTP/WS traffic (~`1 min` cold start)**. No artificial keep-alive pingers added. Live RSS memory can be inspected in **Render Dashboard → Metrics**.
- **Neon PostgreSQL Free:** **`16.70 MB`** used (`7,268` balls, **`710.09 B/ball`** incl. indexes). `1 GB` storage fits `~0.94 GB` projected through Jan 31 (lower with idle sleep). Compute cap is **`100 CU-hours/mo`** (~`16.7 days` if continuous 24/7; extends when Render sleeps and Neon scales to zero after `5 min` idle).
- **Upstash Redis Free (`500K cmds/mo`):** **`0` commands** consumed while `REDIS_ENABLED=false` on single-instance Render Free.
- **Gemini Free (`gemini-3.5-flash-lite`):** Dynamic ~`15 RPM / ~500 RPD` cap; with `batchSize=12` / `batchWaitMs=24000`, covers **`~14%–21%`** of continuous 24/7 balls (higher % during intermittent demo use), with deterministic fallback covering the rest.
- **Total Spend:** **`$0.00`** (no credit cards, paid plans, or billing activated).
- **Automated Tests:** **`95/95` passing** (`67` backend unit/API + `16` frontend + `12` isolated PostgreSQL integration).
