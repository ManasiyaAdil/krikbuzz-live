# Architecture — Krikbuzz Live

## Overview (Through Phase 2)

```mermaid
flowchart LR
  Browser["React + Vite Frontend (2.5s HTTP Polling)"] -->|REST JSON| API["Express API (TypeScript)"]
  Scheduler["MatchSimulatorScheduler (chained setTimeout)"] --> MatchService["MatchService"]
  API --> AuthMW["Auth & RBAC Middleware"]
  API --> MatchService
  MatchService --> MatchRepo["PrismaMatchRepository (SELECT FOR UPDATE)"]
  MatchService --> EventBus["InProcessMatchEventBus (Phase 3 WS hook)"]
  MatchRepo --> Rules["Pure Cricket Rules & Stats Engine"]
  MatchRepo --> PG[("Neon PostgreSQL 18.7")]
  EventBus -.-> WS["Phase 3: Native ws Hub"]
```

## Cricket Simulation Components (`backend/src/`)
1. **`cricket/rules.ts`**: Pure, side-effect-free scoring rules, overs formatting (`floor(legalBalls/6).legalBalls%6`), CRR/RRR/SR/Econ math (zero-safe), delivery generator with injectable `RandomSource`, deterministic factual description builder, and `applyDelivery()` transition function.
2. **`cricket/stats.ts`**: Aggregates batting (`runs`, `ballsFaced` excluding wides but including no-balls, `4s`, `6s`, `SR`, dismissal) and bowling (`legalBalls`, `overs`, `runsConceded`, `wickets`, `wides`, `noBalls`, `Econ`) directly from committed `Ball` rows (single source of truth).
3. **`cricket/events.ts`**: Defines post-commit domain events (`over_started`, `ball_committed`, `over_completed`, `innings_completed`, `match_cycle_completed`) and `MatchEventPublisher` interface ready for Phase 3 WebSocket broadcasting and Phase 4 predictions.
4. **`cricket/simulator.ts`**: Sequential chained-`setTimeout` scheduler with `inFlight` lock, graceful shutdown, and zero overlapping ticks. Default cadence `BALL_INTERVAL_MS=2000`.
5. **`repositories/match.repository.ts`**:
   - Wraps every delivery in a PostgreSQL transaction using `SELECT id FROM matches WHERE id = $1 FOR UPDATE` to serialize concurrent simulator ticks, multi-instance writers, and manual admin requests.
   - Atomically allocates `currentSeq + 1`, inserts `Ball`, updates `Innings`, and handles over/innings/match-cycle transitions without ever resetting `seq` or `Match.id = "demo"`.
   - Caches immutable fictional team/player rosters per `matchId` to reduce WAN database round-trips per tick.
6. **`services/match.service.ts`**: Shared entry point for both automatic ticks and `POST /api/matches/:id/simulate`. Publishes domain events **strictly after** database commit.

## Restart Recovery & Loop Isolation
- On restart, the scheduler resumes from persisted `matches`, `match_cycles`, and `innings` rows.
- When Cycle `N` completes (chase achieved, overs exhausted, or 10 wickets lost), Cycle `N` is marked `completed` with `winnerTeamId` and `resultText`, and Cycle `N+1` is immediately created (alternating batting-first team). Historical cycles, innings, and balls remain intact; `match.currentSeq` keeps increasing monotonically.

## Simplified Rules & Known Limitations (Honest Scope)
- **Format:** Simulated 5-over showcase (30 legal balls per innings, max 10 wickets).
- **Dismissals:** Supports `bowled`, `caught`, `lbw`, `stumped`, and `hit_wicket` on legal deliveries only. Wickets are intentionally excluded on no-balls and wides; `run_out`, `bye`, and `leg_bye` are not generated in Phase 2.
- **Real-time transport:** Phase 2 uses temporary 2.5s HTTP polling in the UI; native WebSocket push arrives in Phase 3.
- **Descriptions:** Delivery descriptions are deterministic factual templates (`isAiGenerated: false`); Gemini AI commentary arrives in Phase 6.
