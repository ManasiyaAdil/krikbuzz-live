# API & WebSocket Contract — Krikbuzz Live

## Implemented Endpoints (Phases 1–2)

### Health & Auth (Phase 1 — unchanged)
- `GET /api/health` → `200 {"status":"ok"}`
- `POST /api/auth/signup` → `201 {"token","user":{"id","email","name","role":"fan"}}`
- `POST /api/auth/login` → `200 {"token","user":{...}}`
- `GET /api/auth/me` (Bearer JWT) → `200 {"user":{...}}`
- `GET /api/admin/status` (Bearer JWT + `admin`) → `200` / `401` / `403`

### Matches (Phase 2)
- `GET /api/matches`
- Auth: Public
- Response `200 OK`:
```json
{
  "matches": [
    {
      "id": "demo",
      "title": "Deccan Volt vs Coastal Titans",
      "formatLabel": "Simulated 5-Over Showcase",
      "isSimulated": true,
      "status": "live",
      "oversPerInnings": 5,
      "currentSeq": 143,
      "teamA": { "id": "...", "name": "Deccan Volt", "shortName": "DVT", "primaryColor": "#B9F227" },
      "teamB": { "id": "...", "name": "Coastal Titans", "shortName": "CTN", "primaryColor": "#38BDF8" },
      "currentCycle": { "id": "...", "cycleNumber": 3, "status": "live", "targetRuns": null, "resultText": null, "winnerTeamId": null },
      "currentInnings": {
        "id": "...", "inningsNumber": 1, "status": "in_progress",
        "battingTeamId": "...", "battingTeamName": "Deccan Volt", "battingTeamShortName": "DVT",
        "bowlingTeamId": "...", "bowlingTeamName": "Coastal Titans", "bowlingTeamShortName": "CTN",
        "runs": 44, "wickets": 0, "legalBalls": 21, "overs": "3.3", "currentOverNumber": 4,
        "extras": 0, "wides": 0, "noBalls": 0, "runRate": 12.57,
        "targetRuns": null, "requiredRunRate": null, "remainingLegalBalls": 9
      },
      "lastCompletedResult": { "cycleNumber": 2, "resultText": "Deccan Volt won by 10 wickets", "winnerTeamId": "..." },
      "updatedAt": "2026-12-21T09:23:08.000Z"
    }
  ]
}
```

### Ball History & Replay (Phase 2)
- `GET /api/matches/:id/balls?since=0`
- Auth: Public
- Validation: `since` must be a non-negative safe integer (default `0`). Invalid values return HTTP `400`; unknown match IDs return HTTP `404`.
- Required response format `200 OK` (always ascending `seq`, never silently truncated):
```json
{
  "balls": [
    {
      "id": "...", "matchId": "demo", "matchCycleId": "...", "cycleNumber": 1,
      "seq": 1, "innings": 1, "over": 1, "ballInOver": 1,
      "batterId": "...", "batterName": "Aarav Kulkarni",
      "bowlerId": "...", "bowlerName": "Sahil Gokhale",
      "runsOffBat": 4, "extraRuns": 0, "runs": 4,
      "extraType": "none", "isLegal": true, "isWicket": false,
      "wicketType": null, "dismissedPlayerId": null,
      "description": "0.1 Sahil Gokhale to Aarav Kulkarni: FOUR! Boundary off the bat.",
      "descriptionSource": "deterministic", "isAiGenerated": false,
      "createdAt": "..."
    }
  ]
}
```

### Detailed Scorecard (Phase 2 Supporting Endpoint)
- `GET /api/matches/:id/scorecard`
- Auth: Public
- Returns batting, bowling, extras, fall of wickets, and match cycle metadata (`404` if match unknown).

### Admin Manual Simulation (Phase 2)
- `POST /api/matches/:id/simulate`
- Auth: Bearer JWT + `role === "admin"` enforced server-side (`401` unauthenticated, `403` fan).
- Uses the exact same transaction-safe `MatchService.simulateOneDelivery()` path as the automatic scheduler.
- Response `201 Created`: `{"ball": {...}, "match": {...}}`.

## Over & Innings Numbering Convention (Prediction Ready)
- `innings`: `1` (first innings) or `2` (second innings) inside a `MatchCycle`.
- `over` (prediction target over number): **1-based** (`legalBalls` 0–5 → `over = 1`, 6–11 → `over = 2`, etc.).
- Displayed cricket overs (`overs`): conventional completed-over notation (`17` legal balls → `"2.5"`, never decimal fraction).
- `ballInOver`: `1..6` for legal balls; `0` for wides and no-balls.
- Over lifecycle events: `over_started` fires on the first delivery of an over (including wide/no-ball); `over_completed` fires after 6 legal balls or with `incomplete: true` if the innings terminates mid-over.

## Upcoming Locked Contract Targets (Not Yet Implemented)
- `WS /ws?matchId=demo&since=0` (Phase 3)
- `POST /api/matches/:id/predictions`, `GET /api/matches/:id/leaderboard` (Phase 4)
- `POST /api/matches/:id/chat` (Phase 5)
- `POST /api/matches/:id/ask` (Phase 6)
