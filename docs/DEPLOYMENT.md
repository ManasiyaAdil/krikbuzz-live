# Deployment Guide — Krikbuzz Live

## Competition Timeline
- **Submission deadline:** 26 December 2026, 11:59 PM IST
- **Minimum uptime requirement:** Until 31 January 2027

## Recommended Production Topology
- **Frontend:** Vercel (static SPA build from `frontend/dist`)
- **Backend:** Always-on Node.js host (Railway, Render paid always-on instance, or VPS) — **do not** use serverless functions for Phase 2+ continuous simulation or persistent WebSockets
- **Database:** Hosted persistent PostgreSQL (Neon, Supabase Postgres, Railway Postgres, or Render Postgres)
- **Redis (Phase 8):** Managed Redis if running multiple WebSocket instances

## Required Production Environment Variables
### Backend
- `NODE_ENV=production`
- `PORT` (provided by host)
- `DATABASE_URL` (PostgreSQL connection string with TLS if required by host)
- `JWT_SECRET` (strong random 48+ byte hex string — **not** placeholder)
- `JWT_EXPIRES_IN=7d`
- `FRONTEND_URL` (exact deployed frontend HTTPS URL)
- `CORS_ORIGINS` (exact allowed origin(s), comma-separated)
- `AI_PROVIDER=gemini`
- `GEMINI_API_KEY` (required in production for approved fan chat, AI commentary, Q&A intent, and innings summaries)
- `GEMINI_MODEL=gemini-3.5-flash-lite`
- `AI_COMMENTARY_ENABLED=true`
- `AI_COMMENTARY_MAX_REQUESTS_PER_DAY=500` (tune according to API tier/budget)
- `AI_COMMENTARY_BATCH_SIZE=6` (cuts API requests 6×; `10` = 10×)
- `AI_COMMENTARY_BATCH_WAIT_MS=4000`
- `AI_COMMENTARY_CONCURRENCY=2`
- `AI_COMMENTARY_MAX_QUEUE=60`
- `REDIS_URL` (TLS `rediss://...` recommended in production)
- `REDIS_ENABLED=true` (only when `REDIS_URL` is configured; `false` for single-instance mode)
- `INSTANCE_ID` (unique per backend instance, e.g. `leader-1`, `gw-2`)
- `SIMULATOR_ENABLED=true` (ONLY on single designated leader; `false` on additional gateways)
- `AI_WORKER_ENABLED=true` (ONLY on single designated worker; `false` on additional gateways)
- `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (generate via `npx web-push generate-vapid-keys`; private key strictly server-side)
- `VAPID_SUBJECT=mailto:your-email@example.com`
- `LOG_LEVEL=info`

### Frontend
- `VITE_API_URL` (exact deployed backend HTTPS URL)
- `VITE_WS_URL` (exact deployed backend WSS URL, e.g. `wss://api.example.com/ws`)

## Post-Deployment Smoke Checks (Phase 1)
1. `GET https://<backend>/api/health` returns HTTP `200` `{"status":"ok"}`.
2. `POST https://<backend>/api/auth/signup` creates a `fan` account (never `admin`).
3. `POST https://<backend>/api/auth/login` returns a valid JWT and user object without `passwordHash`.
4. `GET https://<backend>/api/admin/status` returns `401` unauthenticated, `403` for a fan token, and `200` for an admin token.
5. Verify CORS allows the deployed frontend origin and rejects unknown origins.
6. Confirm no secrets are exposed in frontend bundle or Git history.

*(Do not purchase any paid hosting services without explicit approval.)*
