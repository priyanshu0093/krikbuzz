# API Documentation — Krikbuzz Live

Base URL (local): `http://localhost:4000`

## Implemented Endpoints

### `GET /api/health`

**Response `200 OK`**:
```json
{
  "status": "ok"
}
```

### `GET /api/health/ready`

Readiness probe verifying PostgreSQL and (when `REDIS_URL` is set) Redis connectivity (`200` or `503`).

### `GET /api/metrics` (Admin)

Requires `Authorization: Bearer <admin-jwt>` (`401` unauthenticated, `403` for `FAN`).
Operational metrics snapshot: process uptime, memory (`rssBytes`, `heapUsedBytes`), API request latency & error rate (`api`), WebSocket connections & broadcast latency (`websocket`), Redis status, cache hit/miss/error counts, simulator lease renewal failures, pending outbox count, AI queue depth/failures (`aiQueue`), AI moderation stats, and chat rate-limit violations.

---

### `POST /api/auth/signup`

Public registration endpoint. Always assigns role `FAN` (client-supplied roles are ignored). Sets an `HttpOnly` refresh cookie (`kb_refresh_token`).

**Request**:
```json
{
  "email": "fan@example.com",
  "password": "SecurePassword123!",
  "name": "Cricket Fan"
}
```

**Response `201 Created`**:
```json
{
  "token": "<access-jwt>",
  "user": {
    "id": "...",
    "name": "Cricket Fan",
    "email": "fan@example.com",
    "role": "FAN"
  }
}
```

---

### `POST /api/auth/login`

Authenticates an active user and sets an `HttpOnly` refresh cookie (`kb_refresh_token`). Returns identical `401` errors for unknown emails or wrong passwords to prevent account enumeration.

**Request**:
```json
{
  "email": "fan@example.com",
  "password": "SecurePassword123!"
}
```

**Response `200 OK`**:
```json
{
  "token": "<access-jwt>",
  "user": {
    "id": "...",
    "name": "Cricket Fan",
    "email": "fan@example.com",
    "role": "FAN"
  }
}
```

---

### `POST /api/auth/refresh`

Rotates the refresh token and issues a new access JWT.
- **Browser clients**: Automatically sends the `HttpOnly` `kb_refresh_token` cookie (`path: /api/auth`).
- **Non-browser API clients**: May send `{ "refreshToken": "<raw-token>" }` in the JSON body.

If a previously rotated or revoked refresh token is reused, the entire token family is revoked and `401` is returned.

**Response `200 OK`**:
```json
{
  "token": "<new-access-jwt>",
  "user": {
    "id": "...",
    "name": "Cricket Fan",
    "email": "fan@example.com",
    "role": "FAN"
  }
}
```

---

### `POST /api/auth/logout`

Revokes the refresh token family (from cookie or `{ "refreshToken": "..." }`) and clears the refresh cookie.

**Response `200 OK`**:
```json
{
  "status": "ok"
}
```

---

### `GET /api/auth/me`

Returns the currently authenticated active user. Requires `Authorization: Bearer <access-jwt>`.

**Response `200 OK`**:
```json
{
  "user": {
    "id": "...",
    "name": "Cricket Fan",
    "email": "fan@example.com",
    "role": "FAN"
  }
}
```

---

### Error Response Format

All errors return a consistent JSON structure:

```json
{
  "error": {
    "code": "UNAUTHORIZED",
    "message": "Invalid or expired authentication token"
  }
}
```

Status codes: `400` (validation/JSON), `401` (missing/invalid/expired auth), `403` (forbidden role), `404` (not found), `409` (duplicate email), `422` (unprocessable domain error), `429` (auth rate limit exceeded), `500` (internal error).

---

## Match Management & Cricket Data APIs (Phase 4)

### `GET /api/matches`

Lists matches with filtering, pagination, and sorting.
Query params: `status` (`SCHEDULED` | `LIVE` | `COMPLETED`), `team`, `page` (default `1`), `limit` (default `20`, max `100`), `sortBy` (`startTime` | `createdAt` | `title`), `sortOrder` (`asc` | `desc`).

### `GET /api/matches/:id`

Returns match details and innings list (e.g. `GET /api/matches/demo`). Returns `404` if not found.

### `GET /api/matches/:id/scoreboard`

Computes live scoreboard, overs (`completedOvers.remainingLegalBalls`), run rate, extras breakdown, boundaries, batter stats, and bowler stats directly from persisted `balls`.

### `GET /api/matches/:id/balls?since=<seq>`

Returns persisted deliveries after `since` (default `0`) in ascending `seq` order, with `hasMore` and `nextSeq` for catch-up replay.

**Response `200 OK`**:
```json
{
  "balls": [],
  "hasMore": false,
  "nextSeq": 0
}
```

### Admin-Only Match Mutations (`Authorization: Bearer <admin-jwt>`)

Returns `401` if unauthenticated, `403` if authenticated as `FAN`:

- `POST /api/matches` — Create match + initial innings 1 & 2 (`201`)
- `PATCH /api/matches/:id` — Update match configuration (`200`)
- `POST /api/matches/:id/start` — Transition `SCHEDULED` → `LIVE` (`200`, `422` if `COMPLETED`)
- `POST /api/matches/:id/complete` — Transition `LIVE` → `COMPLETED` (`200`, `422` if `SCHEDULED`)
- `POST /api/matches/:id/innings` — Add an innings (e.g., Super Over `inningsNumber: 3`) (`201`, `409` if duplicate)

### `POST /api/matches/:id/simulate` (Admin)

Controls the background ball simulator for a match (`Authorization: Bearer <admin-jwt>`).

**Request** (defaults to `{ "action": "start" }` if empty):
```json
{
  "action": "start",
  "intervalMs": 2500
}
```
Supported actions: `start` | `stop` | `pause` | `resume` | `status`.

**Response `200 OK`**:
```json
{
  "simulator": {
    "matchId": "demo",
    "state": "running",
    "intervalMs": 2500,
    "lastSeq": 1,
    "lastTickAt": "2026-12-22T02:15:00.000Z",
    "consecutiveErrors": 0
  }
}
```

### `GET /api/matches/:id/simulate` (Admin)

Returns current simulator status for `:id`.

### `POST /api/auth/ws-ticket`

Issues a short-lived (30s), single-use `HttpOnly` cookie (`kb_ws_ticket`, `path: /ws`) for browser WebSocket authentication without putting JWTs in query parameters. Requires `Authorization: Bearer <access-jwt>`.

**Response `200 OK`**:
```json
{
  "status": "ok"
}
```

---

## Real-Time WebSocket Contract (Phase 6)

### `WS /ws?matchId=<id>&since=<seq>`

Native WebSocket endpoint (`ws` package).

- **Authentication**: `Authorization: Bearer <access-jwt>` header (non-browser clients) OR `kb_ws_ticket` `HttpOnly` cookie from `POST /api/auth/ws-ticket` (browser clients). Tokens in query parameters are rejected (`401`).
- **Replay & Live Delivery**: Replays all persisted balls with `seq > since` in ascending order, merges any live events that arrived during replay, deduplicates by `seq`, and streams live deliveries as JSON:

```json
{
  "type": "ball",
  "seq": 101,
  "matchId": "demo",
  "inningsNumber": 1,
  "overNumber": 16,
  "ballNumber": 5,
  "runs": 4,
  "extras": 0,
  "totalRuns": 4,
  "isLegal": true,
  "isWicket": false,
  "createdAt": "2026-12-22T02:16:00.000Z"
}
```

## Predictions Engine & Live Leaderboard (Phase 7)

### `POST /api/matches/:id/predictions`

Submit an over-run prediction (`Authorization: Bearer <fan-jwt>`). One prediction per user per `(matchId, innings, over)`, allowed only before the target over begins.

**Request**:
```json
{
  "innings": 1,
  "over": 5,
  "bucket": "6-10"
}
```
Allowed buckets: `"0-5"`, `"6-10"`, `"11+"`.

**Response `201 Created`**:
```json
{
  "prediction": {
    "id": "...",
    "userId": "...",
    "matchId": "demo",
    "innings": 1,
    "over": 5,
    "bucket": "6-10",
    "points": 0,
    "status": "OPEN",
    "createdAt": "...",
    "updatedAt": "..."
  }
}
```

### `GET /api/matches/:id/leaderboard?page=1&limit=50`

Returns ranked leaderboard aggregated in PostgreSQL (`totalPoints DESC`, `correctPredictions DESC`, `userId ASC`).

### `GET /api/matches/:id/predictions/me`

Returns the authenticated user's predictions and scoring status for `:id`.

### `GET /api/matches/:id/predictions?page=1&limit=50`

Returns public match predictions (display name, bucket, points, status; no private user fields).

### WebSocket Leaderboard Event

Broadcast to `LIVE` match subscribers when an over settlement scores predictions:
```json
{
  "type": "leaderboard",
  "matchId": "demo",
  "updatedAt": "2026-12-22T02:22:00.000Z",
  "leaderboard": []
}
```

## Real-Time Fan Chat & AI Moderation (Phase 8)

### `POST /api/matches/:id/chat`

Send a fan chat message (`Authorization: Bearer <fan-jwt>`). Enforces a per-user rate limit of **5 messages per 10 seconds** (`429 TOO_MANY_REQUESTS` with `Retry-After`) and evaluates content with AI moderation before persisting or broadcasting.

**Request**:
```json
{
  "text": "What a fantastic six!"
}
```

**Response `201 Created`**:
```json
{
  "message": {
    "id": "...",
    "matchId": "demo",
    "user": { "id": "...", "name": "Cricket Fan" },
    "text": "What a fantastic six!",
    "createdAt": "2026-12-22T02:25:00.000Z"
  }
}
```

**Moderation Rejection `422 Unprocessable Entity`**:
```json
{
  "error": {
    "code": "MESSAGE_REJECTED",
    "message": "Your message could not be sent."
  }
}
```

**Moderation Provider Outage/Timeout `503 Service Unavailable`**:
Fail-safe rejection (`MODERATION_UNAVAILABLE`) without persisting or broadcasting unmoderated content.

### `GET /api/matches/:id/chat?cursor=<id>&limit=50`

Returns approved chat messages in chronological order using cursor-based pagination (`{ messages, nextCursor, hasMore }`).

### WebSocket Chat Event

Broadcast to `LIVE` subscribers of the match via `WsHub` + `RedisPubSubBridge`:
```json
{
  "type": "chat_message",
  "message": {
    "id": "...",
    "matchId": "demo",
    "user": { "id": "...", "name": "Cricket Fan" },
    "text": "What a fantastic six!",
    "createdAt": "2026-12-22T02:25:00.000Z"
  }
}
```

## AI Intelligence Engine (Phase 9)

### `POST /api/matches/:id/ask`

Grounded match Q&A (`Authorization: Bearer <fan-jwt>`). Uses deterministic intent routing + PostgreSQL facts (`MatchStatisticsService`), optional Gemini phrasing, and numeric claim validation (`validateGroundedNumericClaims`).

**Request**:
```json
{
  "question": "Who is the top scorer?"
}
```

**Response `200 OK`**:
```json
{
  "answer": "Rohit Sharma is the top scorer with 10 runs off 3 balls (strike rate 333.33)."
}
```

If match data is unavailable or the question is unsupported, returns:
```json
{
  "answer": "I don't have enough verified match data to answer that question."
}
```

### `GET /api/matches/:id/innings/:inningsNumber/summary`

Generates (or returns cached) AI innings summary with 3 verified highlights for a `COMPLETED` innings (`422` if incomplete).

### WebSocket AI Commentary Event

Broadcast asynchronously after `AICommentary` is persisted (`COMPLETED`), without blocking live `ball` delivery:
```json
{
  "type": "ai_commentary",
  "matchId": "demo",
  "ballSeq": 101,
  "text": "Cracking shot! The batter finds the boundary with a beautifully timed four."
}
```
