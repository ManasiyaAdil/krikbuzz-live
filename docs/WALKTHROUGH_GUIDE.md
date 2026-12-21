# Walkthrough Guide — Krikbuzz Live (Through Phase 2)

## Key Phase 2 Files
1. **`backend/src/cricket/rules.ts`**: Pure deterministic rules (`formatOvers`, `calculateRunRate`, `applyDelivery`, `generateDeliveryOutcome`, `buildDeterministicDescription`).
2. **`backend/src/cricket/stats.ts`**: Single-source-of-truth batting & bowling stats computed from committed `Ball` rows.
3. **`backend/src/cricket/events.ts`**: Post-commit domain events (`over_started`, `ball_committed`, `over_completed`, `innings_completed`, `match_cycle_completed`).
4. **`backend/src/cricket/simulator.ts`**: Chained `setTimeout` scheduler (`BALL_INTERVAL_MS=2000`) with graceful shutdown.
5. **`backend/src/repositories/match.repository.ts`**: `SELECT ... FOR UPDATE` PostgreSQL transaction engine + immutable roster cache.
6. **`backend/src/routes/match.routes.ts`**: `GET /api/matches`, `GET /api/matches/:id/balls?since=0`, `GET /api/matches/:id/scorecard`, admin-only `POST /api/matches/:id/simulate`.
7. **`frontend/src/pages/HomePage.tsx` & `ScorecardPanel.tsx`**: Live HTTP-polling match centre (`2.5s`), scorecard switcher, recent pills, and deterministic ball-by-ball feed.
