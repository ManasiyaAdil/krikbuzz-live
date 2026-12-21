# Walkthrough Guide — Krikbuzz Live (Through Phase 4)

## Key Phase 4 Files
1. **`backend/src/predictions/rules.ts`**: Pure bucket boundaries (`0-5`, `6-10`, `11+`), 9-case `10/3/0` matrix, `computePredictionWindow()`, and deterministic `rankLeaderboard()`.
2. **`backend/src/repositories/prediction.repository.ts`**: Row-locked `placePredictionAtomic()`, idempotent `settleOverPredictions()`, `reconcilePendingSettlements()` crash recovery, voiding unplayed overs, and private-data-free `getLeaderboard()`.
3. **`backend/src/services/prediction.service.ts`**: Async `setImmediate()` lifecycle listener keeping ball WS fan-out fast, plus startup recovery.
4. **`backend/src/controllers/prediction.controller.ts` & `routes/match.routes.ts`**: `POST /predictions`, `GET /leaderboard`, `GET /predictions/window`, `GET /predictions/me`.
5. **`frontend/src/components/PredictionPanel.tsx` & `LeaderboardPanel.tsx`**: Responsive prediction card, personal history, live leaderboard with `All Cycles` / `Current Cycle` tabs, and stale-REST overwrite protection.
