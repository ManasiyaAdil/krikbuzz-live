# Implementation Plan — Krikbuzz Live

Deadline: **26 December 2026, 11:59 PM IST** (uptime required until **31 January 2027**).

- [x] **Phase 1: Foundation, database schema, authentication & initial UI** (Neon PostgreSQL 18.7 verified, admin CLI + login + RBAC verified in isolated `krikbuzz_test` schema, secret scan clean)
- [x] **Phase 2: Cricket simulation engine & live scoreboard**
  - Pure rules/stats/event engine, `MatchSimulatorScheduler` (`BALL_INTERVAL_MS=2000`), `SELECT ... FOR UPDATE` transactions
  - `GET /api/matches`, `GET /api/matches/:id/balls?since=0`, `GET /api/matches/:id/scorecard`, admin-only `POST /api/matches/:id/simulate`
  - Live connected scoreboard, scorecard panel, deterministic ball feed, temporary HTTP polling (`2.5s`), admin manual simulate button
  - 34/34 backend tests (incl. isolated `krikbuzz_test` concurrency, rollback, restart recovery, and full match-cycle loop) + 5/5 frontend tests + live 65s & 32s optimized soak + browser desktop/mobile verification
- [ ] **Phase 3: Native WebSocket, persistent sequencing & reconnect replay**
- [ ] **Phase 4: Predictions & leaderboard**
- [ ] **Phase 5: Fan chat, moderation & rate limiting**
- [ ] **Phase 6: AI commentary, grounded Q&A & innings summary**
- [ ] **Phase 7: Complete UI/UX & accessibility polish**
- [ ] **Phase 8: Redis pub/sub multi-instance scaling & bonus features**
- [ ] **Phase 9: Security audit, 50-client WS benchmark, contract testing & deployment**
