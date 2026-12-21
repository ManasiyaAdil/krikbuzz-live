# API & WebSocket Contract — Krikbuzz Live (Through Phase 3)

## REST Endpoints (Unchanged from Phases 1–2)
- `GET /api/health` → `200 {"status":"ok"}`
- `POST /api/auth/signup` → `201 {"token","user":{"id","email","name","role":"fan"}}`
- `POST /api/auth/login` → `200 {"token","user":{...}}`
- `GET /api/auth/me` (Bearer JWT) → `200 {"user":{...}}`
- `GET /api/admin/status` (Bearer JWT + `admin`) → `200` / `401` / `403`
- `GET /api/matches` → `200 {"matches":[...]}` (includes `"demo"`)
- `GET /api/matches/:id/balls?since=0` → `200 {"balls":[...]}` (ascending `seq`, never truncated, `400` invalid `since`, `404` unknown match)
- `GET /api/matches/:id/scorecard` → `200` batting, bowling, extras, fall of wickets
- `POST /api/matches/:id/simulate` (Bearer JWT + `admin`) → `201 {"ball":{...},"match":{...}}`

## Native WebSocket Endpoint (Phase 3)
**Endpoint:** `/ws?matchId=demo&since=0` (native `ws` library; **not** Socket.IO)

### Upgrade Parameters & Validation
- `matchId` (required): `^[a-zA-Z0-9_-]{1,64}$`; unknown matches rejected with HTTP `404`.
- `since` (optional): non-negative safe integer.
  - **When omitted:** defaults to `0` (replays all committed deliveries from `seq 1`).
  - **When `since > latestSeq`:** valid; sends empty replay (`replayedCount: 0`) and waits in live mode for `seq > since`.
  - **When invalid (`-1`, `abc`, `1.5`, unsafe integer):** rejected with HTTP `400`.
- Wrong path: rejected with HTTP `404`.
- Unauthorized browser `Origin`: rejected with HTTP `403` (missing `Origin` permitted for CLI/test clients).
- Public subscriptions require **no authentication** and expose **no private user data**.

### Canonical Ball Event (`type: "ball"`)
Same schema for both historical replay (`isReplay: true`) and live fan-out (`isReplay: false`). Mandated top-level fields: **`type: "ball"`** and increasing integer **`seq`**.
```json
{
  "type": "ball",
  "seq": 199,
  "id": "uuid",
  "matchId": "demo",
  "matchCycleId": "uuid",
  "cycleNumber": 4,
  "innings": 1,
  "over": 3,
  "ballInOver": 1,
  "batterId": "uuid",
  "batterName": "Karan Malhotra",
  "bowlerId": "uuid",
  "bowlerName": "Harshil Patel",
  "runsOffBat": 2,
  "extraRuns": 0,
  "runs": 2,
  "extraType": "none",
  "isLegal": true,
  "isWicket": false,
  "wicketType": null,
  "dismissedPlayerId": null,
  "description": "2.1 Harshil Patel to Karan Malhotra: 2 runs completed.",
  "descriptionSource": "deterministic",
  "isAiGenerated": false,
  "isReplay": false,
  "createdAt": "2026-12-21T09:40:07.000Z",
  "committedAt": "2026-12-21T09:40:07.010Z",
  "broadcastAt": "2026-12-21T09:40:07.012Z",
  "scoreboard": {
    "status": "live", "cycleNumber": 4, "inningsNumber": 1, "inningsStatus": "in_progress",
    "battingTeamId": "...", "battingTeamName": "Coastal Titans", "battingTeamShortName": "CTN",
    "bowlingTeamId": "...", "bowlingTeamName": "Deccan Volt", "bowlingTeamShortName": "DVT",
    "runs": 21, "wickets": 1, "legalBalls": 13, "overs": "2.1", "currentOverNumber": 3,
    "extras": 1, "wides": 1, "noBalls": 0, "runRate": 9.69,
    "targetRuns": null, "requiredRunRate": null, "remainingLegalBalls": 17,
    "lastCompletedResult": null
  }
}
```
*(Note: `scoreboard` is embedded on live deliveries for zero per-client DB queries; replay frames omit `scoreboard` to keep large catch-up batches compact.)*

### Control / Error Messages
- `{"type":"replay_complete","matchId":"demo","lastSeq":199,"replayedCount":3}`
- `{"type":"error","code":"READ_ONLY_CHANNEL","error":"Public match WebSocket stream is read-only"}`

## Upcoming Locked Contract Targets (Not Yet Implemented)
- `POST /api/matches/:id/predictions`, `GET /api/matches/:id/leaderboard` (Phase 4)
- `POST /api/matches/:id/chat` (Phase 5)
- `POST /api/matches/:id/ask` (Phase 6)
