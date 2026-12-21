# Walkthrough Guide — Krikbuzz Live (Through Phase 3)

## Key Phase 3 Files
1. **`backend/src/ws/protocol.ts`**: Canonical `WsBallMessage` (`type: "ball"`, top-level `seq`), `WsScoreboardSnapshot`, and strict `parseUpgradeRequest()`.
2. **`backend/src/ws/publisher.ts`**: `WsBroadcastTransport` abstraction (`InProcessWsBroadcastTransport` now; Redis pub/sub ready in Phase 8).
3. **`backend/src/ws/hub.ts`**: `MatchWebSocketHub` — race-safe `replaying → live` state machine, bounded batch replay, dedup, gap reconciliation, heartbeat, backpressure (`1013`), Origin check, connection limits, graceful shutdown.
4. **`backend/src/repositories/match.repository.ts`**: `getMatchCursor()`, `getBallsRange()`, and fast-path `onCommitted` publishing right after transaction commit.
5. **`frontend/src/hooks/useMatchWebSocket.ts`**: Reusable React hook handling REST→WS cursor handoff, dedup, gap catch-up, jittered exponential backoff, offline/online recovery, StrictMode safety, and `4`/`6`/`W` flash state.
6. **`tests/load/ws-load-test.ts`**: Reproducible 50-client native `ws` benchmark (`npm run load:ws`).
