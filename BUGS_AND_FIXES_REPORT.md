# Bugs & Defects Report — Krikbuzz Live

**Last Updated:** 2026-12-27 (IST) — *Final Production Hardening & Audit*

---

## Newly Identified & Fixed in Phase 2–3 Hardening (Verified Locally — Pending Push & Deploy)

1. **[FIXED LOCALLY] Ask AI `"Invalid or expired authentication token."` & Infinite `"Reconnecting..."` on 15m JWT Expiry:**
   - **Root Cause:** `apiFetch` in [`frontend/src/services/apiClient.ts`](file:///Users/priyanshu/Developer/Krikbuzz/frontend/src/services/apiClient.ts) did not auto-refresh expired 15-minute access tokens on `401`, causing Ask AI queries and `useMatchWebSocket`'s `requestWsTicket()` to fail repeatedly.
   - **Fix:** Added single-flight `refreshAccessTokenSingleFlight()` on `401` (when an active session or `sessionStorage` hint exists) with one retry, transitioning cleanly to unauthenticated if refresh fails.
   - **Verification:** Added frontend Vitest case (`10/10` passed).

2. **[FIXED LOCALLY] Production WebSocket Replay Defaulted Innings 2 Balls to `inningsNumber = 1`:**
   - **Root Cause:** `wsHub.ts` checked `if (inningsNumberById.size === 0 && db)`, which was `false` in production because `server.ts` omits `options.client`.
   - **Fix:** Uses `inningsRepository.findByMatchId(conn.matchId, db)` (auto-resolving `getPrismaClient()` safely) in [`backend/src/ws/wsHub.ts`](file:///Users/priyanshu/Developer/Krikbuzz/backend/src/ws/wsHub.ts).
   - **Verification:** Verified in [`backend/tests/ws.unit.test.ts`](file:///Users/priyanshu/Developer/Krikbuzz/backend/tests/ws.unit.test.ts) (`inningsNumber: 2` asserted on replayed ball `seq=121`).

3. **[FIXED LOCALLY] Missing WebSocket `Origin` Validation, Per-IP Limit, Jittered Backoff, Offline State & Gap Recovery:**
   - **Fixes:** Added `Origin` allowlist check in [`wsAuth.ts`](file:///Users/priyanshu/Developer/Krikbuzz/backend/src/ws/wsAuth.ts), `WS_MAX_CONNECTIONS_PER_IP` + safe JSON `ping/pong`/malformed frame handling in [`wsHub.ts`](file:///Users/priyanshu/Developer/Krikbuzz/backend/src/ws/wsHub.ts), and exponential backoff with jitter + `offline`/`online` state + sequence-gap catch-up (`onGapDetected`) in [`useMatchWebSocket.ts`](file:///Users/priyanshu/Developer/Krikbuzz/frontend/src/hooks/useMatchWebSocket.ts) & [`MatchCentrePage.tsx`](file:///Users/priyanshu/Developer/Krikbuzz/frontend/src/pages/MatchCentrePage.tsx).

4. **[FIXED LOCALLY] Missing `REDIS_ENABLED` Feature Flag & Explicit Redis Health States (`connected`/`disabled`/`unavailable`):**
   - **Fixes:** Added `REDIS_ENABLED` + `isRedisEnabled()` in [`env.ts`](file:///Users/priyanshu/Developer/Krikbuzz/backend/src/config/env.ts), startup timeout & `'unavailable'` handling in [`redisPubSub.ts`](file:///Users/priyanshu/Developer/Krikbuzz/backend/src/ws/redisPubSub.ts) & [`wsServer.ts`](file:///Users/priyanshu/Developer/Krikbuzz/backend/src/ws/wsServer.ts), and non-crashing readiness reporting (`ready` / `degraded` / `not_ready`, `checks.redis: connected | disabled | unavailable`) in [`health.controller.ts`](file:///Users/priyanshu/Developer/Krikbuzz/backend/src/controllers/health.controller.ts).
   - **Test Fixes:** Fixed missing `await Promise.all([r1.ping(), r2.ping()])` in [`chat.integration.test.ts`](file:///Users/priyanshu/Developer/Krikbuzz/backend/tests/chat.integration.test.ts) and mocked `inningsRepository.findByMatchId` in [`ws.unit.test.ts`](file:///Users/priyanshu/Developer/Krikbuzz/backend/tests/ws.unit.test.ts).

---

## Previously Fixed Defects (Deployed in `c66127b` & Verified)
- Production `demo` match rotated cleanly (`20.0` ov, `120` legal balls, no `20.1` overrun); `GET /api/matches/demo/balls?since=0` includes `inningsNumber` live; cross-origin `SameSite=None; Secure` + CSRF checks active; Gemini RPM quota isolation + fail-closed chat moderation `429` retry; `/venues` directory; `PlayerComparisonCard` `360px` wrap fix.

---

## Remaining Open Items
1. **[OPEN — LOCAL HARDENING NOT YET PUSHED]** Phase 2–9 edits (`apiClient`, `wsAuth`, `wsHub`, `wsServer`, `redisPubSub`, `health.controller`, `useMatchWebSocket`, `README`, `ARCHITECTURE`) await user approval to push & deploy.
2. **[OPEN — CHROME AUDIT NOT RUN / BLOCKED]** Live browser verification at `360px`–`1440px` must still be completed manually or once Chrome debugging is enabled.
3. **[INFRASTRUCTURE CONSTRAINT]** Render Free production runs single-instance without Redis (`REDIS_ENABLED=false`, `"redis": "disabled"`).
