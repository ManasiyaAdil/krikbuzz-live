# Architecture — Krikbuzz Live (Through Phase 4)

```mermaid
flowchart LR
  Clients["Web Clients & 50+ WS Clients"] <-->|WS /ws + non-ball events| WSHub["MatchWebSocketHub (ws)"]
  Clients -->|REST + Bearer JWT| API["Express API (TypeScript)"]
  API --> MatchSvc["MatchService"]
  API --> PredSvc["PredictionService"]
  Scheduler["MatchSimulatorScheduler (2000ms)"] --> MatchSvc
  MatchSvc -->|SELECT FOR UPDATE on matches| MatchRepo["PrismaMatchRepository"]
  PredSvc -->|SELECT FOR UPDATE on matches| PredRepo["PrismaPredictionRepository"]
  MatchRepo -->|Fast-path post-commit| EventBus["InProcessMatchEventBus"]
  EventBus -->|Sync fast-path| WSHub
  EventBus -->|Async setImmediate| PredSvc
  PredSvc -->|prediction_window & leaderboard_updated| WSHub
  MatchRepo --> PG[("Neon PostgreSQL 18.7")]
  PredRepo --> PG
```

## Phase 4 Predictions & Atomic Locking
- **Shared lock order (zero deadlocks):** Both `PrismaMatchRepository.simulateOneDelivery()` and `PrismaPredictionRepository.placePredictionAtomic()` acquire `SELECT id FROM matches WHERE id = $1 FOR UPDATE` first inside `prisma.$transaction`.
- **Over-start lock:** On the first delivery of an over (legal ball, wide, or no-ball), the simulator atomically flips all `pending` predictions for `(matchCycleId, inningsNumber, overNumber)` to `status = 'locked'`. Any late `POST /predictions` request sees the ball row and returns HTTP `409 PREDICTION_LOCKED`.
- **Uniqueness & cycle isolation:** Database constraint `@@unique([userId, matchCycleId, inningsNumber, overNumber])` guarantees one prediction per fan per over per cycle. Demo match loops create a new `MatchCycle` row so historical predictions are preserved forever.
- **Durable idempotent settlement & crash recovery:**
  - `settleOverPredictions()` updates each row conditionally with `WHERE status IN ('pending', 'locked')`, preventing double-awarded points even under repeated events.
  - Started overs that end early (all-out or chase achieved) are settled using actual runs scored (including extras).
  - Unplayed overs in completed innings are marked `status = 'voided'`, `points = 0` (distinguishable from wrong guesses).
  - On backend startup, `recoverPendingSettlements()` reconciles any stranded pending/locked rows belonging to completed overs or innings.
- **Non-blocking realtime path:** Settlement and leaderboard queries run inside `setImmediate()` listeners, keeping ball commit-to-client latency unaffected (`max 15ms` in Phase 4 50-client test).
- **Safe WS events:** `prediction_window` and `leaderboard_updated` carry **no `seq` field** so ball replay cursors and deduplication remain untouched. No private user predictions or emails are broadcast publicly.
- **Reconciliation improvement:** `WS_RECONCILE_INTERVAL_MS` tuned to `4000ms`, skipping DB cursor checks whenever a live `ball_committed` event arrived within the last `3000ms` (faster dropped-event recovery with zero extra queries during healthy live flow).
