# WebSocket & Load Test Report (M3 + G1) — Krikbuzz Live

**Audit Date:** 2026-12-27 (IST) — *Phases 1–10 Verification*  
**Load Test Environment:** **ISOLATED LOCAL SERVER(S)** backed by isolated PostgreSQL (`127.0.0.1:5434/krikbuzz_live_test`) and temporary local Redis (`127.0.0.1:6380`, cleaned up after test).  
**Production `wss://krikbuzz-1qqz.onrender.com/ws`:** Phase 2–3 code not yet deployed; production load test not run per non-destructive policy.

---

## 1. Load & Scaling Matrix (Isolated Local Verification)

| Mode / Test Run | Clients | Deliveries | Missing / Dupes / Out-of-Order | Measured Latency | Reconnect Replay & Notes |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **Single-Instance (`127.0.0.1:4100`, pre-settled tokens)** | **`50 / 50` (100%)** | `200` | `0 / 0 / 0` | **`avg 7 ms` / `p50 8 ms` / `max 11 ms`** | Replay `[43..45]` since `42` (`inOrderNoDuplicates: true`). |
| **Single-Instance (`127.0.0.1:4103`, `REDIS_ENABLED=false`)** | **`50 / 50` (100%)** | `200` | `0 / 0 / 0` | **`p50 5 ms`** (`avg 577 ms` / `max 2305 ms` from 1 ball emitted during user signup batch) | `ready` → `redis: "disabled"`; replay `[21, 22]` since `20`; server restart recovery `seq 22 -> 23`. |
| **Two-Instance + Redis (`4101` + `4102`, `REDIS_ENABLED=true`) — 10 clients** | **`10 / 10` (100%)** | `30` | `0 / 0 / 0` | **`avg 22 ms` / `p50 6 ms` / `max 55 ms`** | Cross-instance Pub/Sub `ready` → `redis: "connected"`; replay `[4, 5, 6]`. |
| **Two-Instance + Redis (`4101` + `4102`) — 25 clients** | **`25 / 25` (100%)** | `100` | `0 / 0 / 0` | **`avg 78 ms` / `p50 6 ms` / `max 321 ms`** | Replay `[9, 10]` since `8`. |
| **Two-Instance + Redis (`4101` + `4102`) — 50 clients** | **`50 / 50` (100%)** | `250` | `0 / 0 / 0` | **`p50 15 ms`** (`avg 560 ms` / `max 2648 ms` from 1 ball emitted during 50-user Argon2 signup) | Cross-instance delivery across 25+25 distinct fans, `0` drops/dupes; replay `[14, 15]`. |
| **Graceful Redis Outage Test (`4101`)** | — | — | — | — | Stopped Redis `6380`: `/api/health` `200 ok`, `/api/health/ready` `200 {"status":"degraded","checks":{"postgres":"up","redis":"unavailable"}}`, simulator continued `seq 16 -> 18`. |
| **Same-User Cap Check (`15` sockets, `1` token)** | `10` kept / `5` closed `1008` | `60` | — | — | Confirmed `WS_MAX_CONNECTIONS_PER_USER=10`. |
| **Vitest WS + Redis Suites (`TEST_REDIS_URL=redis://127.0.0.1:6380`)** | `50 / 50` | `1,000` | `0 / 0 / 0` | `< 1000 ms` | **`20/20` files (`86/86` tests) PASS** (`ws.unit` `5/5`, `scaling.unit` `6/6`, `scaling.integration` `2/2`, `ws.redis.integration` `1/1`, `chat.integration` `2/2`). |
| **Vitest Default Mode (No Redis)** | `50 / 50` | `1,000` | `0 / 0 / 0` | `< 1000 ms` | **`18` passed, `2` skipped (`20` files); `82` passed, `4` skipped (`86` tests)**. |
