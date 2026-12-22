# Operations Runbook — Krikbuzz Live

Operational target: Keep the live demo match (`id: "demo"`) running continuously until **31 January 2027**.

## 1. Starting the Application
- **Single-origin production (recommended):** Build both workspaces (`npm run build`), then start backend with `NODE_ENV=production node backend/dist/server.js`. Express automatically serves `frontend/dist`, REST `/api/*`, and native `/ws`.
- **Single automatic simulator rule:** Set `SIMULATOR_ENABLED=true` and `AI_WORKER_ENABLED=true` on **exactly one** instance (`INSTANCE_ID=leader-1`). Any extra WebSocket gateway instance must run with both `false`.

## 2. Safe Restart & Recovery
- Send `SIGTERM` — backend drains HTTP server, stops simulator cleanly, closes WS hub (`1001`), flushes Redis clients, and disconnects Prisma.
- On startup, backend automatically:
  1. Recovers stranded pending/locked predictions (`recoverPendingSettlements`).
  2. Re-queues pending ball commentary (`recoverPendingCommentary`).
  3. Generates any missing completed innings summaries (`recoverPendingSummaries`).
  4. Resumes simulation strictly from persisted `Match.currentSeq` (never resets!).

## 3. Health & Monitoring Checks
- `GET https://<DOMAIN>/api/health` → expect HTTP `200` `{"status":"ok"}`.
- `GET https://<DOMAIN>/api/matches` → verify `demo` exists and `currentSeq` advances every `2–3s`.
- `GET https://<DOMAIN>/api/matches/demo/ai-metrics` (Bearer admin token) → monitor `queueDepth`, `circuitState`, `requestsToday`, `aiAccepted`, `validationRejected`, `fallbackUsed`.

## 4. Database, Storage & Quota Watchpoints
- **Neon PostgreSQL storage (critical):** Measured ~`1.2 KB/ball` early on small table (typically `400–700 B/ball` amortized with indexes at scale). At `2s/ball` = `43,200 balls/day` → `~1.73M balls` in 40 days (`~0.7–2.0 GB`). Free Neon tier (`512 MB`) will fill before 31 Jan — upgrade to Neon Launch or increase `BALL_INTERVAL_MS` to `2500ms` (`34,560 balls/day`) + monitor disk weekly. **Never delete historical balls destructively.**
- **Gemini API quotas:** Tune `AI_COMMENTARY_BATCH_SIZE` (`6–10`) and `AI_COMMENTARY_MAX_REQUESTS_PER_DAY` conservatively below tier limits. When exhausted or tripped, circuit breaker opens cleanly for `30s` and deterministic fallback keeps the match live.
- **Lost WebSocket events:** Clients detect sequence gaps automatically and call `GET /api/matches/demo/balls?since=<lastSeq>`. Server reconciliation runs every `4s` if no live event arrived in the last `3s`.

## 5. Redis Troubleshooting
- Verify connectivity via `REDIS_ENABLED=true` logs (`redis_connected` for `publisher`, `subscriber`, `command`).
- If Redis drops: chat rate limiting fails closed (`503`) to prevent unmoderated spam; ball deliveries continue committing to PostgreSQL and replay cleanly via `/balls?since=` or WS reconnect.

## 6. Secret Rotation
Rotate immediately if any key may have been exposed externally:
1. **Gemini:** Create new key in Google AI Studio → update host env `GEMINI_API_KEY` → redeploy → revoke old key.
2. **Neon DB:** Reset role password in Neon Console → update `DATABASE_URL` → restart.
3. **JWT:** Set new 48+ byte random `JWT_SECRET` (invalidates existing user tokens cleanly).
4. **VAPID:** Run `npx web-push generate-vapid-keys` → update `VAPID_PUBLIC_KEY` & `VAPID_PRIVATE_KEY` (users re-subscribe cleanly).
5. Always run `node scripts/check-secrets.cjs` before pushing to GitHub.
