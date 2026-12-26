# Official Requirements Scorecard — Krikbuzz Live

**Evaluation Standard:** Mandatory Core = 100 pts (M1–M7); Good-to-Have (G1–G2) & Bonus (B1–B3, +30 pts) reported separately.  
**Pre-Deployment Review Context:** Local code fixes + unit + isolated PostgreSQL integration + isolated single-instance WS load tests executed; post-fix Chrome browser verification is **NOT RUN / BLOCKED**, and updates have **not yet been pushed/deployed**.

---

## 1. Core Mandatory Requirements (100 Points)

| ID | Area | Max Pts | Status | Impl. Completeness | Verified Functionality | Observed Evidence & Remaining Verification Gaps |
| :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| **M1** | **Authentication & Roles** | 10 | **PARTIAL** | **9.5 / 10** | **8.0 / 10** | **Verified:** Argon2id, JWT `sub/role/iss/aud`, refresh token family revocation, RBAC (`403` fan / `200` admin), `SameSite=None; Secure` + `assertCookieCsrfSafe` (`auth.unit` `8/8`), `auth.integration` (`6/6`), `security.regression` (`4/4`), `sessionStorage` hint fix (`9/9` frontend). **Gap:** Real browser Vercel↔Render cross-site cookie refresh **NOT RUN / BLOCKED**. |
| **M2** | **Live Feed & Data Model** | 12 | **PARTIAL** | **11.0 / 12** | **9.5 / 12** | **Verified:** `inningsNumber` in `/api/matches/:id/balls` (`match.service.ts` + fallback in `MatchCentrePage.tsx`), `FOR UPDATE` legal-ball guard in `matchSimulator.ts`, `demo` `20`-over T20I sync; `match.integration` (`5/5`), `simulator.integration` (`3/3`), `database.integration` (`7/7`), `simulator.unit` (`5/5`), `scoreboard.unit` (`3/3`), `overs.test` (`1/1`). **Gaps:** Post-fix browser UI check **NOT RUN / BLOCKED**; external SportStatsAPI pipeline absent (`0` external fixtures). |
| **M3** | **Realtime WebSocket (50 clients < 1s + Replay)** | 20 | **PARTIAL** | **18.0 / 20** | **15.0 / 20** | **Verified (Isolated Local Single-Instance `127.0.0.1:4100`):** `50/50` distinct fan accounts (`100%`), `200` live deliveries, `0` drops/dupes/out-of-order, **`7 ms` avg / `11 ms` max latency**, reconnect replay verified; same-user `15`-socket test verified `WS_MAX_CONNECTIONS_PER_USER=10`. `ws.unit` (`4/4`), `scaling.unit` (`6/6`). **Gaps:** Browser `kb_ws_ticket` flow **NOT RUN / BLOCKED**; live `wss://krikbuzz-1qqz.onrender.com/ws` 50-client check pending deploy; Redis suites **SKIPPED** (`2` files / `4` tests). |
| **M4** | **Predictions & Leaderboard** | 15 | **PARTIAL** | **14.5 / 15** | **12.5 / 15** | **Verified:** `predictions.unit` (`4/4`), `predictions.integration` (`3/3`), isolated HTTP future over `201`, dup `409`, completed over `422`, `/predictions/me` `200`, `/leaderboard` `200`. **Gap:** Post-fix browser prediction UI flow **NOT RUN / BLOCKED**. |
| **M5** | **Fan Chat (Realtime, Rate Limit, AI Mod)** | 10 | **PARTIAL** | **10.0 / 10** | **7.5 / 10** | **Verified:** Strictly fail-closed moderation (`422 MESSAGE_REJECTED`, `503 MODERATION_UNAVAILABLE`), shared Gemini cooldown (`recordGeminiRateLimit`) + transient `429` single retry (`chat.unit` `7/7`), `chat.integration` (`2/2`), isolated HTTP `429` per-user rate limit (`5/10s`). **Gaps:** Live un-throttled Gemini HTTP `201`/`422` verification after quota fix & browser chat UI check **NOT RUN / BLOCKED** until deployed. |
| **M6** | **AI Features (Commentary, Ask, Guardrails)** | 18 | **PARTIAL** | **17.5 / 18** | **14.0 / 18** | **Verified:** Grounded commentary validator & Ask the Match numeric guardrails (`ai.unit` `9/9`, `ai.integration` `2/2`), `10s` non-key commentary pacing + cooldown deterministic fallback (`formatDeterministicBallCommentary`), auxiliary fixtures skipped (`sim-*`, `other-match`), isolated HTTP score & `"Bitcoin"` refusal verified, mid-innings `422` behavior confirmed & UI `"Pending Innings End"` state added. **Gap:** Browser Ask AI panel check **NOT RUN / BLOCKED**. |
| **M7** | **Engineering & Product Quality** | 15 | **PARTIAL** | **14.5 / 15** | **10.0 / 15** | **Verified:** Frontend `typecheck`/`lint`/`build`/`test` (`9/9`) passed; backend `typecheck`/`build`/`test` (`18/20` files, `81/85` tests; `2` Redis files / `4` tests `SKIPPED`) passed; clean security/git scan; `/venues` grounded directory implemented; `PlayerComparisonCard` `360px` wrap fix, `min-w-0` Overview, `overflow-x: clip` sticky tabs, date formatting. **Gap:** Post-fix Chrome audit (`360px`–`1440px`) **NOT RUN / BLOCKED**. |
| **CORE TOTAL** | **M1–M7** | **100** | **PARTIAL** | **95.0 / 100 (95.0%)** | **76.5 / 100 (76.5%)** | — |

---

## 2. Good-to-Have & Bonus Features (Reported Separately)

| ID | Feature | Status | Evidence & Notes |
| :--- | :--- | :---: | :--- |
| **G1** | **Redis Pub/Sub Multi-Instance Scaling** | **PARTIAL / NOT IMPLEMENTED** | Intentionally excluded under Render Free constraint; `tests/scaling.integration.test.ts` (`2`) and `tests/ws.redis.integration.test.ts` (`1`) + 1 conditional test (**`4` skipped total**) remain **SKIPPED**. Multi-instance WS broadcasting is not guaranteed without a distributed message broker. |
| **G2** | **AI Innings Summary (3 Highlights)** | **PARTIAL** | Intentionally returns `HTTP 422` while innings status is `IN_PROGRESS` (tested in `ai.unit` & `ai.integration`) to avoid inventing mid-innings highlights; returns 3 verified highlights when `COMPLETED`; Stats tab renders `"Pending Innings End"` cleanly while innings 1 runs. |
| **B1–B3** | **Wicket Push, Offline PWA Scorecard, Voice Ask AI** | **PARTIAL (Browser NOT RUN)** | Implemented (`sw.js`, `manifest.webmanifest`, `useWicketNotifications.ts`, `AskAIPanel.tsx`); post-fix Chrome runtime checks **NOT RUN / BLOCKED**. |
