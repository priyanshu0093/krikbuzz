# Backend Security, Reliability & Quality Audit — Krikbuzz Live

**Date**: 2026-12-22  
**Scope**: Full backend (`backend/src/`, `backend/prisma/`, `backend/tests/`, `docker-compose.yml`, `nginx.conf`) across Phases 1–10.

---

## Executive Summary

A systematic audit of authentication, authorization, API validation, PostgreSQL transactions, Redis coordination, WebSocket security, cricket scoring, AI grounding, and operational hardening identified **0 CRITICAL**, **2 HIGH**, **3 MEDIUM**, and **2 LOW** findings. All HIGH and MEDIUM findings are addressed in Phase 11.

---

## Findings & Remediation Status

### CRITICAL
*None identified.*
- Passwords use Argon2id; raw refresh tokens and passwords are never stored or logged.
- Public signup unconditionally assigns `FAN`; admin mutations enforce `authenticate` + `requireAdmin`.
- Ball sequence allocation is atomic (`next_ball_seq` row lock + PostgreSQL `simulator_fence_token`).
- WebSocket upgrade never accepts JWTs in query parameters.
- AI `Ask the Match` uses parameterized Prisma queries and numeric claim validation (no arbitrary SQL).

---

### HIGH

#### H-1: Outbox Event Completion/Failure Not Ownership-Checked
- **Location**: `backend/src/events/outbox.service.ts` (`claimAndPublishBatch`)
- **Risk**: After claiming rows with `lease_owner = this.ownerId`, updates to `PUBLISHED`, `PENDING`, or `FAILED` used `where: { id: row.id }` without checking `leaseOwner` and `status: 'PROCESSING'`. If a worker stalled past the 15s lease and another worker reclaimed the row, the stale worker could overwrite the newer worker's state.
- **Fix**: Updated `PUBLISHED`, `PENDING`, and `FAILED` writes to use `updateMany({ where: { id: row.id, leaseOwner: this.ownerId, status: 'PROCESSING' }, ... })`.

#### H-2: Unauthenticated Operational Metrics Endpoint (`/api/metrics`)
- **Location**: `backend/src/routes/index.ts`
- **Risk**: `GET /api/metrics` exposed internal runtime telemetry (memory usage, WebSocket connection counts, Redis status, outbox backlog, moderation counts) without authentication.
- **Fix**: Protected `GET /api/metrics` with `authenticate` + `requireAdmin` while keeping `GET /api/health` and `GET /api/health/ready` as standard health/readiness probes.

---

### MEDIUM

#### M-1: Missing Explicit HTTP Server Timeouts
- **Location**: `backend/src/server.ts`
- **Risk**: Node's default `requestTimeout` (300s) and `keepAliveTimeout` (5s) can leave slow HTTP requests open too long or cause `502 Bad Gateway` races behind Nginx (whose default keep-alive is 60s).
- **Fix**: Configured `server.requestTimeout = 30_000`, `server.headersTimeout = 66_000`, and `server.keepAliveTimeout = 65_000`.

#### M-2: Missing API Latency, API Error Rate, Broadcast Latency, and AI Failure Metrics
- **Location**: `backend/src/controllers/health.controller.ts`, `backend/src/ai/aiQueue.service.ts`, `backend/src/ws/wsHub.ts`
- **Risk**: `/api/metrics` lacked API request latency, 5xx/4xx error rate, AI job failure counts, and WebSocket broadcast latency.
- **Fix**: Added `apiMetricsMiddleware` (`totalRequests`, `errorResponses`, `avgLatencyMs`, `p95LatencyMs`), `aiQueueService.getMetrics()`, and `wsHub` `lastBroadcastLatencyMs`.

#### M-3: Production Wildcard CORS Warning
- **Location**: `backend/src/app.ts`
- **Risk**: Configuring `CORS_ORIGIN=*` in `production` weakens browser origin isolation.
- **Fix**: Added startup warning log when `NODE_ENV === 'production'` and `CORS_ORIGIN === '*'`.

---

### LOW

#### L-1: `POST /api/auth/ws-ticket` Missing Rate Limiter
- **Location**: `backend/src/routes/auth.routes.ts`
- **Fix**: Added `authRateLimiter` to `POST /api/auth/ws-ticket`.

#### L-2: Live PostgreSQL/Redis Integration Execution Blocked by Local Environment
- **Status**: Open (Operational)
- **Details**: Docker Desktop daemon is not running and local Homebrew PostgreSQL requires credentials not configured in `.env`. All 9 PostgreSQL/Redis integration test suites are implemented and skip cleanly when `TEST_DATABASE_URL`/`TEST_REDIS_URL` are unset; they must be run in CI or locally once Docker is started.
