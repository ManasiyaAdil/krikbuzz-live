# API & WebSocket Contract — Krikbuzz Live

This document tracks both **implemented Phase 1 endpoints** and **locked contract targets** for Phases 2–6.

## Phase 1 Implemented Endpoints

### 1. Health Check
- `GET /api/health`
- Auth: Public
- Response `200 OK`:
```json
{"status":"ok"}
```

### 2. User Registration
- `POST /api/auth/signup`
- Auth: Public (rate limited)
- Request body:
```json
{"email":"user@example.com","password":"password123","name":"Test User"}
```
- Validation:
  - `email`: valid email, trimmed, lowercased, max 254 chars
  - `password`: 8–72 chars (max 72 avoids bcrypt truncation)
  - `name`: 2–80 chars, trimmed
  - `role`: ignored/stripped; public signup **always** assigns `"fan"`
- Response `201 Created`:
```json
{"token":"JWT_TOKEN","user":{"id":"USER_ID","email":"user@example.com","name":"Test User","role":"fan"}}
```
- Errors: `400` validation failed, `409` email already exists, `429` rate limited, `503` database unavailable

### 3. User Login
- `POST /api/auth/login`
- Auth: Public (rate limited)
- Request body:
```json
{"email":"user@example.com","password":"password123"}
```
- Response `200 OK`:
```json
{"token":"JWT_TOKEN","user":{"id":"USER_ID","email":"user@example.com","name":"Test User","role":"fan"}}
```
- Errors: `400` validation failed, `401` invalid email or password (same message for unknown email vs wrong password), `429` rate limited, `503` database unavailable

### 4. Current Authenticated User
- `GET /api/auth/me`
- Auth: `Authorization: Bearer TOKEN`
- Response `200 OK`:
```json
{"user":{"id":"USER_ID","email":"user@example.com","name":"Test User","role":"fan"}}
```
- Errors: `401` missing/invalid/expired token

### 5. Admin RBAC Status Check (Phase 1 Verification Endpoint)
- `GET /api/admin/status`
- Auth: `Authorization: Bearer TOKEN` + `role === "admin"` enforced server-side
- Response `200 OK`:
```json
{"status":"authorized","phase":1,"simulationEngine":"planned_phase_2","actor":{"id":"...","email":"...","name":"...","role":"admin"}}
```
- Errors: `401` unauthenticated, `403` authenticated non-admin (`fan`)

---

## Upcoming Locked Contract Targets (Not Yet Implemented)

| Endpoint / Channel | Target Phase | Contract Summary |
|---|---|---|
| `GET /api/matches` | Phase 2 | Lists matches including exact ID `"demo"` |
| `POST /api/matches/:id/simulate` | Phase 2 | Admin-only manual delivery trigger (`401`/`403`) |
| `GET /api/matches/:id/balls?since=0` | Phase 3 | Returns `{"balls":[...]}` in ascending `seq` order |
| `WS /ws?matchId=demo&since=0` | Phase 3 | Native `ws`, ordered missed-ball replay before live events |
| `POST /api/matches/:id/predictions` | Phase 4 | Buckets `"0-5"`, `"6-10"`, `"11+"`; 10/3/0 scoring |
| `GET /api/matches/:id/leaderboard` | Phase 4 | Deterministic ranked totals |
| `POST /api/matches/:id/chat` | Phase 5 | 5 msgs/10s (`429`), AI moderation (`422`) |
| `POST /api/matches/:id/ask` | Phase 6 | Grounded Q&A returning `{"answer":"..."}` |

### Over & Innings Numbering Convention (Schema Level)
- `inningsNumber`: `1` (first innings) or `2` (second innings) within a `MatchCycle`.
- `overNumber`: 1-indexed (`legalBalls` 0–5 → over `1`, 6–11 → over `2`, etc.).
- `ballInOver`: `1..6` for legal balls; `0` for illegal deliveries (wides, no-balls).
- `Match.currentSeq` and `Ball.seq`: globally increasing integers per match, never reset across restarts or demo loops.
