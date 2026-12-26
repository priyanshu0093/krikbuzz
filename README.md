# Krikbuzz Live

Real-time cricket match centre built for the **India AI Open Round 2 — Full Stack Developer** challenge.

- **Frontend (Vercel):** React 19, Vite, TypeScript, Tailwind CSS, TanStack Query, Zustand, Framer Motion, PWA Service Worker (`sw.js`).
- **Backend (Render Free / Node):** Node.js, Express, TypeScript, Prisma 7 (`@prisma/adapter-pg` + `pg`), PostgreSQL (Supabase), Native WebSocket (`ws`), Optional Redis Pub/Sub & Distributed Lease (`ioredis`), Google Gemini (`2.5-flash`).

---

## Core Capabilities & Implementation Status

| Area | Status | Notes |
| :--- | :--- | :--- |
| **M1 — Authentication & Roles** | **Implemented** | Argon2id password hashing, 15m JWTs (`sub`, `role`, `iss`, `aud`), rotating refresh tokens with family reuse revocation, `SameSite=None; Secure` + CSRF checks cross-origin, server-side `FAN`/`ADMIN` RBAC, automatic client token refresh on 401. |
| **M2 — Live Feed & Data Model** | **Implemented** | PostgreSQL + Prisma 7 event-sourced `balls` (`(matchId, seq)` unique), `innings` derived scorecards reconstructible via `recalculateFromBalls()`, `inningsNumber` included on `/balls`, row-locked `demo` simulator (`< 3s` tick). |
| **M3 — Realtime WebSocket & Replay** | **Implemented** | Native `ws` (`/ws?matchId=<id>&since=<seq>`), one-time `kb_ws_ticket` or Bearer JWT, `Origin` check, `ping/pong` heartbeat, per-user & per-IP limits, `REPLAYING -> LIVE` bounded buffer deduplication, client jittered backoff, offline/gap recovery. |
| **M4 — Predictions & Leaderboard** | **Implemented** | One over-run bucket (`0-5`, `6-10`, `11+`) per fan per over, atomic over locking when over starts, deterministic settlement (`10` exact / `3` adjacent / `0` wrong) & idempotent settlement ledger, paginated match leaderboard. |
| **M5 — Fan Chat** | **Implemented** | Real-time WS chat broadcast, `5 msgs / 10s` sliding window (`429`), strict fail-closed Gemini AI moderation (`422` toxic, `503` provider unavailable) with transient `429` single retry and background-commentary quota isolation. |
| **M6 — AI Commentary & Ask the Match** | **Implemented** | Async non-blocking commentary queue (`other-match`/`sim-*` excluded, `10s` pacing + cooldown deterministic fallback), strict numeric claim validation (`validateGroundedNumericClaims`), grounded Ask the Match Q&A with refusal guardrails. |
| **M7 — Engineering & Product Quality** | **Implemented** | Responsive layout (`360px`–`1440px`), `/venues` live directory, Vitest unit + PostgreSQL integration suites, ESLint, TypeScript strict checks. |
| **G1 — Redis Pub/Sub Multi-Instance Scaling** | **Partial / Optional Flag** | Code & 2-instance integration tests (`REDIS_ENABLED=true`, `REDIS_URL`) verified locally; **disabled in Render Free production** (`REDIS_ENABLED=false`, `"redis": "disabled"`). Multi-instance WS fanout is not guaranteed without a Redis broker. |
| **G2 — AI Innings Summary (3 Highlights)** | **Implemented (Post-Innings)** | Generates 3 grounded highlights when `innings.status === 'COMPLETED'`; intentionally returns `422` while an innings is `IN_PROGRESS` to avoid fabricating highlights. |
| **B1–B3 — Bonus Features** | **Implemented** | Web Push Wicket Alerts (`useWicketNotifications`), Offline PWA Scorecard cache (`sw.js`), Voice Ask the Match mic capture (`AskAIPanel`). |

---

## Setup & Running Locally

### 1. Environment Variables

Configure `backend/.env` and `frontend/.env` from `.env.example` (never commit `.env` files or secrets):

- **Backend key variables** (`backend/.env.example`): `NODE_ENV`, `PORT`, `CORS_ORIGIN`, `DATABASE_URL`, `TEST_DATABASE_URL`, `JWT_SECRET` (>= 32 chars), `SIMULATOR_INTERVAL_MS`, `SIMULATOR_AUTO_START_DEMO`, `WS_HEARTBEAT_INTERVAL_MS`, `WS_MAX_CONNECTIONS_PER_USER`, `WS_MAX_CONNECTIONS_PER_IP`, `GEMINI_API_KEY`, `REDIS_ENABLED` (`true`/`false`), `REDIS_URL`.
- **Frontend key variables** (`frontend/.env.example`): `VITE_API_BASE_URL`, `VITE_WS_BASE_URL`.

### 2. Migrate & Seed Database

```bash
cd backend
npm install
npm run db:generate
npm run db:migrate:deploy   # or db:migrate:dev locally
npm run db:seed
```

> **Evaluation Credentials Note:** Use the public `/signup` screen (or `POST /api/auth/signup`) to create a standard `FAN` evaluation account cleanly. Admin accounts are provisioned strictly via environment configuration (`SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`) and never hardcoded or exposed in documentation.

### 3. Start Servers & Run Verification Suites

**Backend (`cd backend`):**
- `npm run dev` — Development server (`tsx watch`)
- `npm run typecheck` — `tsc --noEmit`
- `npm run build` — Compile TypeScript to `dist/`
- `npm test` — Unit & PostgreSQL integration suites (`TEST_DATABASE_URL` required; Redis tests skip cleanly unless `TEST_REDIS_URL` is set)
- `TEST_REDIS_URL="redis://127.0.0.1:6379" npm test` — Runs full 20-file suite including Redis Pub/Sub & distributed lease tests
- `API_BASE_URL=http://127.0.0.1:4100 WS_URL="ws://127.0.0.1:4100/ws?matchId=demo&since=0" AUTO_REGISTER=true CLIENT_COUNT=50 npm run load:ws` — Multi-account WebSocket load & reconnect replay harness

**Frontend (`cd frontend`):**
- `npm run dev` — Vite dev server
- `npm run typecheck && npm run lint && npm run build && npm test` — Full static + Vitest UI verification

---

## Known Limitations & Tradeoffs

1. **Free-Tier Deployment (No Redis in Render Free):** Render Free runs 1 instance (`WEB_CONCURRENCY=1`, `REDIS_ENABLED=false`). Multi-instance horizontal WS fanout requires provisioning Redis (e.g. Upstash) and setting `REDIS_ENABLED=true` + `REDIS_URL`.
2. **Cold Starts:** Render Free sleeps after 15 minutes of inactivity (~25–30s cold wake without periodic `/api/health` pings).
3. **Gemini Free-Tier RPM Quotas:** Background simulator commentary on `demo` automatically yields to shared `429` cooldowns and uses deterministic ball-level fallback so interactive Fan Chat moderation remains available.

---

## AI Usage Log & Verification Guardrails

- **Runtime AI Provider:** Google Gemini (`gemini-2.5-flash`) powers asynchronous ball commentary, Ask the Match Q&A formatting, Fan Chat moderation (`422` unsafe, `503` outage), and post-innings summaries.
- **Anti-Hallucination & Safety:** Numeric claims in AI responses are validated against verified PostgreSQL scoreboard/ball numbers (`validateGroundedNumericClaims` and `validateCommentaryText`), unanswerable questions fall back to deterministic data or explicit insufficiency responses, and chat moderation fails closed on provider outages.

---

## Further Documentation

- [ARCHITECTURE.md](./ARCHITECTURE.md) — System architecture, WebSocket replay algorithm, Redis mode, sequence strategy, and walkthrough Q&A
- [API_DOCUMENTATION.md](./API_DOCUMENTATION.md) — Full HTTP and WebSocket contract specification
- [COMPLETE_QA_REPORT.md](./COMPLETE_QA_REPORT.md) & [PRODUCTION_READINESS_REPORT.md](./PRODUCTION_READINESS_REPORT.md) — Verification results and readiness audit
