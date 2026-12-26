# WebSocket & Load Test Report (M3) — Krikbuzz Live

**Audit Date:** 2026-12-27 (IST) — *Final Pre-Deployment Review*  
**Test Environment:** **ISOLATED LOCAL SINGLE-INSTANCE SERVER ONLY** (`http://127.0.0.1:4100` / `ws://127.0.0.1:4100`, isolated local PostgreSQL `127.0.0.1:5434/krikbuzz_live_test`, Redis **disabled**).  
**Production `wss://krikbuzz-1qqz.onrender.com/ws`:** **NOT RUN** (pre-deploy review; fixes not yet deployed).

---

## 1. Execution Summary (Isolated Local Single-Instance & Vitest)

| Test Run | Scope & Auth Mode | Clients Connected | Deliveries | Missing / Dupes / Out-of-Order | Measured Latency | Reconnect Replay | Status |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **`npm run load:ws` (10 clients)** | Isolated local (`127.0.0.1:4100`), `AUTO_REGISTER=true` (10 distinct accounts), `6s` live stream (`since=latestSeq`) | **10 / 10 (100%)** | `30` | `0 / 0 / 0` | **`avg 4 ms` / `p50 3 ms` / `p95 6 ms` / `max 7 ms`** | `[59, 60]` since `58` (`inOrderNoDuplicates: true`) | **PASS (Local Single-Instance)** |
| **`npm run load:ws` (25 clients)** | Isolated local (`127.0.0.1:4100`), `AUTO_REGISTER=true` (25 distinct accounts), `6s` live stream (`since=latestSeq`) | **25 / 25 (100%)** | `75` | `0 / 0 / 0` | `p50 4 ms` (`avg 434 ms` / `max 1296 ms` from 1 pre-connect ball) | `[62, 63, 64]` since `61` (`inOrderNoDuplicates: true`) | **PASS (Local Single-Instance)** |
| **`npm run load:ws` (50 clients — Live Fanout)** | Isolated local (`127.0.0.1:4100`), `AUTO_REGISTER=true` (**50 distinct accounts**), `10s` live stream (`since=latestSeq`) | **50 / 50 (100%)** | `200` (`4` balls × `50`) | `0 / 0 / 0` | **`avg 7 ms` / `p50 8 ms` / `p95 11 ms` / `p99 11 ms` / `max 11 ms`** | `[43, 44, 45]` since `42` (`inOrderNoDuplicates: true`) | **PASS (Local Single-Instance)** |
| **Same-User Cap Verification (15 sockets, 1 user)** | Isolated local (`127.0.0.1:4100`), single `JWT_TOKEN` | `10` retained / `5` closed `1008` | `60` | `connectionFailures: 5`, `missingAcrossClients: 30` | — | — | **CONFIRMED CAP = 10/user** |
| **`tests/ws.unit.test.ts`** | Latest `npm test` run after all code edits | `50 / 50` (mocked) | `1,000` | `0 / 0 / 0` | `< 1000 ms` asserted | Exact `[101..104]` | **PASS (`4/4`)** |
| **`tests/scaling.unit.test.ts`** | Latest `npm test` run (mocked 2-instance bus) | `50 / 50` (mocked) | `1,000` | `0 / 0 / 0` | `< 1000 ms` asserted | — | **PASS (`6/6`)** |
| **`tests/scaling.integration.test.ts` (2) & `ws.redis.integration.test.ts` (1)** | Redis-backed multi-instance pub/sub | — | — | — | — | — | **SKIPPED (Redis Excluded)** |

---

## 2. Constraints Documented

- **Redis Excluded (`G1` = PARTIAL / NOT IMPLEMENTED):** Render Free deployment uses a single instance without Redis. Multi-instance WS broadcasting is not guaranteed without a distributed broker.
- **Browser `kb_ws_ticket` (`SameSite=None; Secure`):** Unit-tested (`auth.unit.test.ts` `8/8`) cleanly; browser check across Vercel ↔ Render remains **NOT RUN / BLOCKED** until deployed.
