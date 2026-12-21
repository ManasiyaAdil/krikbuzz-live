# Architecture — Krikbuzz Live (Through Phase 3)

```mermaid
flowchart LR
  Clients["50+ Native WS Clients / React SPA"] <-->|WS /ws?matchId=demo&since=N| WSHub["MatchWebSocketHub (ws)"]
  Clients -->|Initial REST + Recovery| API["Express API (TypeScript)"]
  Scheduler["MatchSimulatorScheduler (2000ms)"] --> MatchService["MatchService"]
  API --> MatchService
  MatchService --> MatchRepo["PrismaMatchRepository (FOR UPDATE)"]
  MatchRepo -->|Fast-path post-commit| EventBus["InProcessMatchEventBus"]
  EventBus --> Transport["WsBroadcastTransport (Redis-ready)"]
  Transport --> WSHub
  MatchRepo --> PG[("Neon PostgreSQL 18.7")]
  WSHub -.->|Replay & 10s Room Reconcile| PG
```

## Race-Safe Replay-to-Live Protocol (`backend/src/ws/hub.ts`)
1. **Register FIRST in `replaying` state** before reading the database high-water mark so no live delivery can slip between snapshot and subscription.
2. **Capture high-water mark** (`matches.current_seq`) from PostgreSQL.
3. **Bounded batch replay** fetches `(since, highWaterMark]` in ascending `seq` order (`replayBatchSize = 200`, looping until complete — never truncating history).
4. **Buffer & deduplicate** any live events arriving during replay in `pendingBuffer: Map<number, WsBallMessage>` keyed by `seq`.
5. **Drain in ascending order:** discard `seq <= lastSentSeq`; if a gap appears (`nextBufferedSeq > lastSentSeq + 1`), reconcile missing balls from PostgreSQL before sending the buffered frame.
6. **Atomic transition to `live` mode** inside a synchronous Node.js tick after buffer drain completes; emits `replay_complete`.
7. **Live mode safety:** drops `seq <= lastSentSeq`; sends `seq === lastSentSeq + 1` using a single serialized JSON string across the whole room; on gap (`seq > lastSentSeq + 1`), flips back to `replaying` and catches up from PostgreSQL.
8. **Room-level periodic reconciliation:** single lightweight cursor query per active room every `10s` recovers completely dropped in-process notifications without querying PostgreSQL per client.

## Heartbeat, Backpressure & Security
- Ping/pong heartbeat every `WS_HEARTBEAT_MS` (`15s` default); unresponsive clients terminated and removed from room.
- Slow clients exceeding `WS_MAX_BUFFERED_BYTES` (`1 MB` default) are closed cleanly with code `1013` so they reconnect and replay from their last processed `seq`.
- Public channel is strictly read-only (`READ_ONLY_CHANNEL` error on client messages); max payload `4096` bytes; browser `Origin` allowlist enforced while non-browser test clients without `Origin` are allowed.
- Global (`WS_MAX_CONNECTIONS=500`) and per-IP (`WS_MAX_CONNECTIONS_PER_IP=100`) limits protect against connection exhaustion.

## Current Single-Instance Limitations & Scaling to 100,000 Fans
- **Current limitation:** `InProcessMatchEventBus` and `InProcessWsBroadcastTransport` work inside a single Node.js instance. The PostgreSQL `FOR UPDATE` lock protects sequence allocation and scoring atomicity, **but does not elect a single automatic simulator leader across multiple servers**.
- **What breaks first at 100,000 fans:** Single-process memory/file descriptors/event-loop fan-out (`100k` open sockets & serializing/sending frames from one Node process), plus simultaneous simulator timers across replicas if scaled horizontally without separating the worker.
- **Planned Phase 8 scaling architecture:** Dedicated single-leader simulator worker → PostgreSQL (durable source of truth) → Redis Pub/Sub → stateless horizontal fleet of WebSocket gateways behind a L7 load balancer (HTTPS/WSS) + replay read-replicas/caching for burst reconnects.
