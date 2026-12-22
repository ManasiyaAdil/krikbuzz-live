# API & WebSocket Contract — Krikbuzz Live (Through Phase 8)

## Health, Auth & Match Endpoints (Unchanged from Phases 1–3)
- `GET /api/health` → `200 {"status":"ok"}`
- `POST /api/auth/signup` → `201 {"token","user":{"id","email","name","role":"fan"}}`
- `POST /api/auth/login` → `200 {"token","user":{...}}`
- `GET /api/auth/me` (Bearer JWT) → `200 {"user":{...}}`
- `GET /api/admin/status` (Bearer JWT + `admin`) → `200` / `401` / `403`
- `GET /api/matches` → `200 {"matches":[...]}`
- `GET /api/matches/:id/balls?since=0` → `200 {"balls":[...]}`
- `GET /api/matches/:id/scorecard` → `200` scorecard
- `POST /api/matches/:id/simulate` (Bearer JWT + `admin`) → `201 {"ball":{...},"match":{...}}`

## Predictions & Leaderboard Endpoints (Phase 4)

### 1. Place Prediction (Mandatory)
- `POST /api/matches/:id/predictions`
- Auth: `Authorization: Bearer TOKEN` (`401` missing/invalid)
- Request body:
```json
{"innings":1,"over":2,"bucket":"6-10"}
```
*(Optional first-party frontend field: `expectedCycleNumber` — never required by external tests.)*
- Allowed buckets: `"0-5"`, `"6-10"`, `"11+"`
- Responses:
  - `201 Created`: `{"prediction":{...},"window":{...}}`
  - `400 Bad Request`: invalid innings/over/bucket
  - `401 Unauthorized`: missing or invalid JWT
  - `404 Not Found`: unknown match
  - `409 Conflict`: `PREDICTION_LOCKED` (over started/completed), `OVER_NOT_ELIGIBLE` (distant future or closed window), `DUPLICATE_PREDICTION`, or `CYCLE_CHANGED`

### 2. Leaderboard (Mandatory)
- `GET /api/matches/:id/leaderboard` (optional `?cycle=current`; default `all` cumulative across cycles)
- Auth: Public
- Tie-break: `totalPoints DESC`, `correctCount DESC`, `userId ASC`
- Never exposes `email`, `passwordHash`, or private fields.
```json
{
  "scope": "all",
  "cycleNumber": null,
  "leaderboard": [
    {"rank":1,"userId":"...","name":"QA Fan One","totalPoints":10,"correctCount":1,"settledCount":1}
  ]
}
```

### 3. Supporting Endpoints
- `GET /api/matches/:id/predictions/window` (public) → `200 {"window":{...}}`
- `GET /api/matches/:id/predictions/me` (Bearer JWT) → `200 {"predictions":[...],"totalPoints":10,"correctCount":1,"settledCount":1}`

## Fan Chat Endpoints (Phase 5)

### 1. Post Chat Message (Mandatory)
- `POST /api/matches/:id/chat`
- Auth: `Authorization: Bearer TOKEN` (`401` missing/invalid; sender identity taken strictly from JWT)
- Request body:
```json
{"text":"Great shot!"}
```
- Validation: NFKC + zero-width/control character normalization, trimmed, 1..500 characters.
- Responses:
  - `201 Created`: `{"message":{"id":"...","matchId":"demo","userId":"...","name":"Fan","text":"Great shot!","createdAt":"..."}}`
  - `400 Bad Request`: empty, whitespace-only, non-string, or >500 chars
  - `401 Unauthorized`: missing or invalid JWT
  - `404 Not Found`: unknown match
  - `422 Unprocessable Entity`: `MODERATION_REJECTED` (blocked abusive, hateful, threatening, obfuscated, or prompt-injection content; NEVER persisted or broadcast)
  - `429 Too Many Requests`: `CHAT_RATE_LIMITED` (more than 5 eligible attempts in any rolling 10-second window; includes `Retry-After` header in seconds; counted before AI calls)
  - `503 Service Unavailable`: AI moderation provider unavailable, unconfigured (`GEMINI_API_KEY` missing), timed out, quota-exceeded, or returned invalid JSON/schema (fail-closed; never silently approves unmoderated chat)

### 2. Chat History (Supporting)
- `GET /api/matches/:id/chat?limit=50&before=<messageId>`
- Auth: Public
- Returns approved messages only, strictly scoped to `:id`, ordered oldest → newest within each page, with cursor pagination (`nextCursor` or `null`). Never exposes `email`, `passwordHash`, tokens, or private moderation metadata.

## Ask the Match, Innings Summaries & AI Metrics (Phase 6)

### 1. Ask the Match (Mandatory)
- `POST /api/matches/:id/ask`
- Auth: Public (rolling rate limit: `10` requests / `30s` per IP → `429` + `Retry-After`)
- Request body: `{"question":"Who is the top scorer?"}` (normalized, `2..300` chars)
- Response (`200`):
```json
{"answer":"The top scorer in Cycle #16, Innings 2 is Rohan Deshmukh with 18 runs off 15 balls (2 fours, 0 sixes, SR 120.0).","source":"deterministic_db_facts","cycleNumber":16}
```
- Preserves exact mandated `{"answer":"..."}` contract. Unsupported, prompt-injection, or secret-extraction questions return `200` with safe refusal `"I don't have enough recorded match data to answer that question accurately."` (`source: "refused"`).
- Errors: `400` invalid question, `404` unknown match, `429` rate limited.

### 2. Innings Summaries (Supporting — G2)
- `GET /api/matches/:id/summaries` → `200 {"summaries":[{id,inningsId,matchCycleId,cycleNumber,inningsNumber,battingTeamName,bowlingTeamName,totalRuns,wickets,overs,highlights:[h1,h2,h3],source:"ai"|"fallback",model,generatedAt}]}`

### 3. Commentary Metrics (Admin Only — Updated Phase 7)
- `GET /api/matches/:id/ai-metrics`
- Auth: `Authorization: Bearer ADMIN_TOKEN` (`401` unauthenticated, `403` fan)
- Response (`200`): `{"commentary":{enabled,queueDepth,inFlight,circuitState,consecutiveFailures,requestsToday,dailyBudget,aiAccepted,validationRejected,fallbackUsed}}`

## WebSocket Protocol (`/ws?matchId=demo&since=0`)
- Ball events unchanged: `{"type":"ball","seq":<int>,...}`
- Non-ball events (NO top-level `seq` field, never advance ball replay cursor):
  - `{"type":"prediction_window","matchId":"demo","window":{...},"updatedAt":"..."}`
  - `{"type":"leaderboard_updated","matchId":"demo","leaderboard":[...],"updatedAt":"..."}`
  - `{"type":"chat","matchId":"demo","message":{"id":"...","userId":"...","name":"Fan","text":"Great shot!","createdAt":"..."}}`
  - `{"type":"commentary_updated","matchId":"demo","ballSeq":123,"commentary":"...","source":"ai"|"fallback","model":"..."}`
  - `{"type":"innings_summary","matchId":"demo","summary":{...}}`

## Web Push Endpoints (Phase 8 Bonus)
- `GET /api/push/vapid-public-key` → `200 {"enabled":boolean,"publicKey":string|null}`
- `POST /api/push/subscribe` → `201 {"subscribed":true,"id":"...","matchId":"demo"}` (SSRF-safe HTTPS-only endpoint validation; rejects loopback/private/link-local/metadata/credentialed URLs with `400`)
- `DELETE /api/push/unsubscribe` → `200 {"unsubscribed":boolean}`
