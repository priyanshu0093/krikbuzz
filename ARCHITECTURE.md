# Architecture — Krikbuzz Live

## Architectural Principles

Krikbuzz Live follows a **modular, layered backend architecture** designed for maintainability, testability, and horizontal scaling readiness:

1. **Strict Separation of Concerns**: Route handlers never contain business logic or direct Prisma queries. Request flow is:
   `Routes -> Middleware -> Controllers -> Services -> Repositories -> Prisma/PostgreSQL`
2. **Testability**: `createApp()` in `backend/src/app.ts` is decoupled from `backend/src/server.ts` so HTTP integration tests can exercise Express without binding a port. Repositories accept an optional `DbClient` (`PrismaClient | PrismaTransactionClient`) for clean transaction participation and isolated test clients.
3. **Fail-Fast Configuration**: Environment variables are validated at startup via Zod (`backend/src/config/env.ts`).
4. **Centralized Error Handling**: Operational errors (`AppError`), Zod validation errors, and malformed JSON map to consistent JSON error responses without leaking stack traces or secrets.
5. **Graceful Lifecycle**: `SIGINT` and `SIGTERM` close the HTTP server and disconnect the PostgreSQL pool (`disconnectDatabase()`) cleanly.

---

## Database Architecture & ER Diagram

```mermaid
erDiagram
    User ||--o{ Prediction : submits
    User ||--o{ ChatMessage : posts
    User ||--o{ Notification : receives
    User ||--o{ AuditLog : triggers
    User ||--o{ RefreshToken : owns
    User ||--o{ PushSubscription : registers

    Match ||--o{ Innings : has
    Match ||--o{ Ball : records
    Match ||--o{ Prediction : receives
    Match ||--o{ PredictionSettlement : settles
    Match ||--o{ ChatMessage : hosts
    Match ||--o{ AICommentary : generates
    Match ||--o{ AIInningsSummary : summarizes
    Match ||--o{ Notification : relates_to
    Match ||--o{ MatchEvent : emits

    Innings ||--o{ Ball : contains
```

### Core Tables

- **`users`**: User accounts (`FAN`, `ADMIN`), unique lowercase `email`, Argon2id `passwordHash`, `isActive`.
- **`matches`**: Match metadata (`id` supports `"demo"`), `teamA`, `teamB`, `status` (`SCHEDULED`, `LIVE`, `COMPLETED`), `currentInnings`, `oversPerInnings`.
- **`innings`**: Per-match innings (`inningsNumber` unique per `matchId`), batting/bowling teams, derived scoreboard fields (`totalRuns`, `totalWickets`, `legalBalls`, `extras`) reconstructible from `balls` via `InningsRepository.recalculateFromBalls()`.
- **`balls`**: Immutable delivery log with unique `(matchId, seq)`, `overNumber`, `ballNumber`, `batter`, `nonStriker`, `bowler`, `runs`, `extras`, `extraType`, `isLegal`, `isWicket`, `wicketType`, `dismissedPlayer`.
- **`predictions`**: Fan over-run predictions (`0-5`, `6-10`, `11+`), unique per `(userId, matchId, inningsNumber, overNumber)`.
- **`chat_messages`**: Fan chat messages with `moderationStatus` (`PENDING`, `APPROVED`, `FLAGGED`, `REJECTED`) and `moderationReason`.
- **`ai_commentaries`**: Per-ball AI commentary with partial unique index enforcing at most one `COMPLETED` record per `(matchId, ballSeq)`.
- **`notifications`**: User notifications (`MATCH_START`, `WICKET`, `MILESTONE`, `PREDICTION_RESULT`, `SYSTEM`).
- **`audit_logs`**: Security and operational audit trail (`userId` nullable with `ON DELETE SET NULL`).

### Additional Supporting Tables

- **`refresh_tokens`**: Tracks revocable refresh token hashes and expiration per user for session management.
- **`prediction_settlements`**: Unique `(matchId, inningsNumber, overNumber)` ledger guaranteeing idempotent over settlement.
- **`background_jobs`**: Persistent job queue with `idempotencyKey`, retry `attempts`, and `runAt` scheduling.
- **`match_events`**: Milestone and lifecycle events (`seq`, `type`, `payload`) for notifications and timelines.
- **`ai_innings_summaries`**: Cached AI innings summaries unique per `(matchId, inningsNumber)`.
- **`push_subscriptions`**: Web Push endpoints and keys (`p256dh`, `auth`) per user.

---

## Integrity Constraints & Indexing Strategy

### Database Constraints
- Unique `users.email`
- Unique `(innings.match_id, innings.innings_number)`
- Unique `(balls.match_id, balls.seq)`
- Unique `(predictions.user_id, predictions.match_id, predictions.innings_number, predictions.over_number)`
- Unique `(prediction_settlements.match_id, prediction_settlements.innings_number, prediction_settlements.over_number)`
- Unique `(ai_innings_summaries.match_id, ai_innings_summaries.innings_number)`
- Partial unique index `ai_commentaries_match_ball_completed_uidx` on `(match_id, ball_seq) WHERE status = 'COMPLETED'`
- PostgreSQL `CHECK` constraints for non-negative `runs`, `extras`, `points`, `legal_balls`, `0 <= total_wickets <= 10`, `innings_number >= 1`, `seq >= 1`, `ball_number >= 1`.

### Indexes
- `matches(status, start_time DESC)` and `matches(created_at DESC)` — fetch latest/live matches.
- `balls(match_id, seq)` (via unique) — catch-up queries `since=<seq>`.
- `balls(match_id, innings_id, seq)` — innings scorecard & ball-by-ball history.
- `predictions(match_id, points DESC)` — match leaderboard aggregation.
- `predictions(user_id, match_id, created_at DESC)` — user prediction history.
- `predictions(match_id, innings_number, over_number, status)` — fast pending prediction lookup during settlement.
- `chat_messages(match_id, moderation_status, created_at DESC)` — recent approved chat feed.
- `notifications(user_id, is_read, created_at DESC)` — unread notifications query.
- `ai_commentaries(match_id, ball_seq)` — commentary lookup by ball sequence.

---

## Authentication & Authorization Architecture (Phase 3)

- **Password Hashing**: Argon2id (`backend/src/auth/password.ts`) with configurable `ARGON2_MEMORY_COST` (64 MiB), `ARGON2_TIME_COST` (3), and `ARGON2_PARALLELISM` (1). Passwords are never logged or returned.
- **Access JWTs**: Short-lived (`15m` default) HS256 JWTs (`backend/src/auth/jwt.ts`) containing `sub` (user ID), `role` (`FAN` | `ADMIN`), `iss` (`krikbuzz-live`), and `aud` (`krikbuzz-live-api`). Accepted exclusively via `Authorization: Bearer <token>` header (never query params).
- **Refresh Token Rotation & Reuse Detection**: 384-bit cryptographically random tokens (`backend/src/auth/refreshToken.ts`), stored only as SHA-256 hashes in `refresh_tokens` with `family_id` and `replaced_by_token_id`. Rotating issues a new token in the same family; reusing any revoked/rotated token revokes the entire `family_id`.
- **RBAC Middleware** (`backend/src/middleware/auth.middleware.ts`): `authenticate` verifies the JWT and active user status; `authorize`, `requireAdmin`, and `requireFan` enforce backend role permissions (`ADMIN` inherits all `FAN` capabilities). Public signup always creates `FAN` accounts; `ADMIN` accounts are created only via the environment-driven seed bootstrap.
- **Future Enhancements**: Email verification OTP and password reset flows are deferred to a future phase.

---

## Real-Time WebSocket & Replay Architecture (Phase 6)

### Reconnect & Replay Race-Condition Prevention

```mermaid
sequenceDiagram
    participant C as Client
    participant H as WsHub
    participant DB as PostgreSQL
    participant S as Simulator / Redis

    C->>H: Connect /ws?matchId=demo&since=100
    H->>H: Register client (state=REPLAYING, lastSentSeq=100)
    par Replay Query
        H->>DB: SELECT balls WHERE matchId='demo' AND seq > 100 ORDER BY seq ASC
    and Live Events During Replay
        S->>H: broadcastBall(seq=102, seq=103)
        H->>H: Buffer [102, 103] in bounded queue
    end
    DB-->>H: Return [101, 102]
    H->>C: Send 101, 102 (lastSentSeq=102)
    H->>H: Drain buffer sorted by seq, skip seq <= 102
    H->>C: Send 103 (lastSentSeq=103)
    H->>H: Switch client state = LIVE
    S->>H: broadcastBall(seq=104)
    H->>C: Send 104 (lastSentSeq=104)
```

- **Redis Pub/Sub**: `RedisPubSubBridge` (`backend/src/ws/redisPubSub.ts`) uses separate `pub` and `sub` `ioredis` clients on `krikbuzz:match:<matchId>:balls` with `originInstanceId` filtering to prevent echo loops across instances. PostgreSQL remains the durable source of truth for replay.

---

## Multi-Instance Distributed Architecture (Phase 10)

```mermaid
flowchart LR
    C1[Fans 1..N] --> LB[Nginx Reverse Proxy / WS Upgrade]
    C2[Fans N+1..M] --> LB
    LB --> B1[Backend Instance 1<br/>Express + WsHub + Simulator Owner]
    LB --> B2[Backend Instance 2<br/>Express + WsHub]
    B1 <-->|Pub/Sub + Lease + Cache| R[(Redis 7)]
    B2 <-->|Pub/Sub + Cache| R
    B1 <-->|Balls + Outbox + Fencing Token| PG[(PostgreSQL 16)]
    B2 <-->|Replay + Predictions + Chat| PG
```

- **Distributed Simulator Ownership & Fencing**: `DistributedSimulatorLease` (`backend/src/redis/simulatorLease.ts`) uses atomic Lua `SET NX PX` + `INCR` fencing tokens synced to `matches.simulator_fence_token`. PostgreSQL rejects any stale simulator whose `fenceToken` no longer matches.
- **Transactional Outbox**: `OutboxEvent` (`backend/src/events/outbox.service.ts`) persists ball/leaderboard events atomically alongside `Ball` writes and claims pending events with `FOR UPDATE SKIP LOCKED`, marking `PUBLISHED` only after publication succeeds.
- **Redis Caching**: `RedisCacheService` (`backend/src/redis/redisCache.ts`) caches scoreboards (5s TTL) and leaderboards (10s TTL) with match-scoped invalidation and transparent PostgreSQL fallback during Redis outages.
