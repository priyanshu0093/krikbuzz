# Official Requirements Scorecard — Krikbuzz Live

**Evaluation Standard:** Mandatory Core = 100 pts (M1–M7); Good-to-Have (G1–G2) & Bonus (B1–B3, +30 pts) reported separately.

---

## 1. Core Mandatory Requirements (100 Points)

| ID | Area | Max Pts | Status | Impl. Completeness | Verified Functionality | Evidence & Remaining Gaps |
| :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| **M1** | **Authentication & Roles** | 10 | **PARTIAL** | **10.0 / 10** | **8.5 / 10** | **Verified:** `auth.unit` (`8/8`), `auth.integration` (`6/6`), `security.regression` (`4/4`), frontend single-flight 401 auto-refresh (`10/10`), `SameSite=None; Secure` + CSRF guards. **Gap:** Real Chrome reload persistence on latest deployed Vercel↔Render pending push & manual browser check. |
| **M2** | **Live Feed & Data Model** | 12 | **PARTIAL** | **11.0 / 12** | **10.5 / 12** | **Verified:** Live production `demo` (`20.0` ov / `120` legal balls, Innings 2 running, `5441->5442` in 4s), `wsHub` replay `inningsNumber` resolution fix (`ws.unit` `5/5`), `match.integration` (`5/5`), `simulator.integration` (`3/3`), `database.integration` (`7/7`). **Gaps:** External SportStatsAPI fixtures inactive (`0`); Chrome UI visual check pending. |
| **M3** | **Realtime WebSocket (50 clients < 1s + Replay)** | 20 | **PARTIAL** | **19.5 / 20** | **17.5 / 20** | **Verified:** Local 1-instance (`50/50`, `p50: 5 ms`, restart `22->23`) & local 2-instance Redis (`50/50`, `p50: 15 ms`), `Origin` validation (`403`), per-IP cap (`1008`), `ping/pong`, `ws.unit` (`5/5`), `ws.redis.integration` (`1/1`), frontend jitter/offline/gap handlers. **Gaps:** Live 50-client WSS test against Render & Chrome ticket flow after Phase 2 push still pending. |
| **M4** | **Predictions & Leaderboard** | 15 | **PARTIAL** | **14.5 / 15** | **12.5 / 15** | **Verified:** `predictions.unit` (`4/4`), `predictions.integration` (`3/3`), live `/leaderboard` (`200`), locking/unique/settlement verified locally. **Gap:** Chrome E2E prediction UI verification **NOT RUN / BLOCKED**. |
| **M5** | **Fan Chat (Realtime, Rate Limit, AI Mod)** | 10 | **PARTIAL** | **10.0 / 10** | **7.5 / 10** | **Verified:** `chat.unit` (`7/7`), `chat.integration` (`2/2` incl. 2-instance Redis rate limit), fail-closed moderation (`422` / `503`), transient `429` retry + shared cooldown. **Gap:** Live production chat `201`/`422` check & browser UI **NOT RUN / BLOCKED**. |
| **M6** | **AI Features (Commentary, Ask, Guardrails)** | 18 | **PARTIAL** | **17.5 / 18** | **14.5 / 18** | **Verified:** `ai.unit` (`9/9`), `ai.integration` (`2/2`), frontend Ask AI 401 auto-refresh (`10/10`), numeric claim validator, deterministic commentary fallback, `gemini` user config untouched. **Gap:** Chrome Ask AI E2E check **NOT RUN / BLOCKED**. |
| **M7** | **Engineering & Product Quality** | 15 | **PARTIAL** | **14.5 / 15** | **10.5 / 15** | **Verified:** `10/10` frontend, `86/86` backend (with Redis) / `82/86` (without Redis), `10/10` Vercel routes `HTTP 200`, updated `README.md` & `ARCHITECTURE.md`, `/venues` directory, security scan clean. **Gap:** Chrome `360px`–`1440px` responsive audit **NOT RUN / BLOCKED**. |
| **CORE TOTAL** | **M1–M7** | **100** | **PARTIAL** | **97.0 / 100 (97.0%)** | **81.5 / 100 (81.5%)** | — |

---

## 2. Good-to-Have & Bonus Features (Reported Separately)

| ID | Feature | Status | Evidence & Notes |
| :--- | :--- | :---: | :--- |
| **G1** | **Redis Pub/Sub Multi-Instance Scaling** | **VERIFIED LOCALLY / DISABLED IN PROD** | Verified locally across 2 instances (`4101`+`4102`, local Redis `6380`, `20/20` Vitest files passed, graceful outage fallback verified). Disabled in Render Free production (`REDIS_ENABLED=false`, `"redis": "disabled"`); multi-instance fanout in prod requires hosted Redis (e.g. Upstash). |
| **G2** | **AI Innings Summary (3 Highlights)** | **PASS (API/Unit/DB)** | Generates 3 grounded highlights when `COMPLETED`; `422` mid-innings intentional & matched by `"Pending Innings End"` UI card. |
| **B1–B3** | **Wicket Push, Offline PWA Scorecard, Voice Ask AI** | **PARTIAL (Browser NOT RUN)** | Implemented (`sw.js`, `manifest.webmanifest`, `useWicketNotifications.ts`, `AskAIPanel.tsx`); post-fix Chrome runtime checks **NOT RUN / BLOCKED**. |
