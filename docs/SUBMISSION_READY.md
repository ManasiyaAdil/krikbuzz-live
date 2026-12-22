# Submission Package — Krikbuzz Live (DRAFT — Do Not Submit Yet)

> **Important:** Pending external URLs and public benchmarks are explicitly marked `[PENDING]` below — nothing is fabricated.

- **GitHub Repository URL:** `[PENDING — create public repo "krikbuzz-live", set real git user.email, push existing history]`
- **Public Live Website URL:** `[PENDING — deploy single-origin Node.js host near Neon Singapore]`
- **Backend API URL:** Same origin (`https://<PUBLIC_DOMAIN>/api`)
- **WebSocket URL:** Same origin (`wss://<PUBLIC_DOMAIN>/ws?matchId=demo&since=0`)

## Three-Line Project Description
Krikbuzz Live is a production-grade, mobile-first real-time simulated cricket match centre powered by PostgreSQL, native WebSockets, and Gemini AI. It delivers lossless sequence-ordered reconnect replay, atomic row-locked over predictions with live leaderboards, and AI-moderated fan chat. Grounded Ask the Match Q&A, micro-batched async ball commentary, and three-highlight innings summaries combine semantic validation with honest deterministic fallbacks.

## Status Snapshot
- **Mandatory Core (M1–M7):** M1, M2, M3, M4, M5, M7 **PASS locally**; M6 **PARTIAL** (real Gemini commentary & grounded Q&A verified, 24/7 uncapped commentary capped by daily API quota). All public deployment columns pending live deploy.
- **Good-to-Have:** G1 Redis pub/sub **PASS locally** (live Upstash Redis TLS two-instance test: `25+25=50` clients, `0` mismatches, single simulator `2125ms` avg, cross-instance replay contiguous, shared Lua `429` + `Retry-After: 9`); G2 AI innings summary **PASS locally**.
- **Bonus:** PWA + offline scorecard **code & unit tests verified** (live HTTPS install pending); Wicket Web Push **code + SSRF/DNS-rebinding guards + VAPID generated locally** (live HTTPS push pending); Voice Ask the Match **code + fallback verified** (live mic check pending).
- **Automated Tests:** **94/94 passing** (re-run verified in final Phase 9 regression).
- **Local 50-Client WS Benchmark:** `1500/1500` received, `0` missing/dupes/out-of-order, `wsFanout max 16ms`, `commitToClient max 538ms` (`0 > 1s`), `simulator over3000ms: 0`.
- **Live Two-Instance Upstash Redis TLS Test:** `25+25=50` clients, `12/12` deliveries (`seq 1234..1245`), `0` mismatches, cross-instance hop `avg 145ms / max 950ms`, cross-instance replay contiguous, shared Lua `429` (`Retry-After: 9`).
- **Public 50-Client WSS Benchmark:** `[PENDING public deployment]`
- **Estimated Hosting Cost (through 31 Jan 2027, ~40 days):**
  - Always-on Node.js host (Railway Hobby `~$5/mo` or Render Starter `~$7/mo`, Singapore region) ≈ **`$7–$10`**
  - Neon PostgreSQL (Launch tier `~$19/mo` recommended since 40 days of 2s/ball history exceeds `512 MB` free tier) ≈ **`$19–$25`**
  - Upstash Redis (free tier sufficient for pub/sub + rate limiting demo load) = **`$0`**
  - Gemini (`gemini-3.5-flash-lite` budgeted) = **`$0` free tier** (or modest pay-as-you-go if 24/7 uncapped commentary requested)
  - **Total practical estimate (approx. 1.3 months): `~$26–$35` (no paid services activated without explicit approval).**
