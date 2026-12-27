# Krikbuzz Live — Real-Time Cricket Match Centre & Grounded AI Analyst

A production-ready, mobile-first real-time cricket broadcast application featuring sub-second WebSocket score updates, ordered reconnect replay, atomic over-runs predictions with live leaderboard scoring, rate-limited & AI-moderated fan chat, grounded "Ask the Match" Q&A with anti-hallucination guardrails, PWA offline scorecard caching, voice Q&A, wicket push alerts, and optional Redis Pub/Sub horizontal scaling.

> **Live Demo Links**
> - **Frontend (Vercel):** https://krikbuzz-live-sooty-delta.vercel.app
> - **Backend API (Render):** https://krikbuzz-live-23wk.onrender.com
> - **WebSocket Feed:** `wss://krikbuzz-live-23wk.onrender.com/ws?matchId=demo`

---

## Quick Demo Access

Open the app and click **Sign In** in the top bar:
- **1-Click Demo Fan:** Instant fan session (`fan@krikbuzz.live`) for predictions, live leaderboard, and fan chat.
- **1-Click Admin:** Instant admin session (`admin@krikbuzz.live` / `Admin@123`) that unlocks the **Admin Match Director** bar (`Next Ball`, `4 Runs`, `6 Runs`, `Wicket`, `Wide`, `Burst x3`).
- **Sign Up (Fan):** Register any custom email/password to test multi-user leaderboard competition and per-user rate limits.

---

## Feature Checklist (M1–M6, G1–G2 & Bonus)

| Module | Capability | Implementation Highlights |
| :--- | :--- | :--- |
| **M1 — Auth & RBAC** | Fan & Admin JWT auth | Bcrypt password hashing, JWT Bearer auth, role-based middleware restricting `/simulate` to `admin` (`403` for fans). |
| **M2 — Always-Live Match** | Continuous 5-over IND vs AUS simulator + Admin controls | Cricket state machine (legal balls, wides/no-balls, wickets, strike rotation, chase target, CRR/RRR, win probability, infinite match cycles) + `POST /api/matches/:id/simulate`. |
| **M3 — Real-Time WS & Replay** | Sub-second broadcast + ordered catch-up | Native `ws` hub with monotonic `seq`, in-memory 300-ball ring cache + MongoDB fallback, `liveBuffer` zero-duplicate replay on `/ws?matchId=demo&since=<seq>`, and 1-click **Test Offline Catch-up** UI demo. |
| **M4 — Over Predictions** | Pre-over lock, auto-scoring, live leaderboard | Buckets `['0-5', '6-10', '11+']`, strict lock once ball 1 of an over starts (`409`), atomic MongoDB compound unique index (1 pick/user/over), auto-scoring on over completion + WS `leaderboard_update`. |
| **M5 — Moderated Fan Chat** | Real-time room with rate limit & AI shield | Sliding-window rate limit (`5 msgs / 10s` -> `429` with countdown), AI + rule-based toxicity moderation (`422` block before DB write/broadcast), live WS delivery. |
| **M6 — Guardrailed AI** | Non-blocking commentary + Grounded "Ask the Match" | Async 1-line AI ball commentary (`commentary_update` WS patch without delaying ball delivery); multi-model Groq/Gemini rotation with circuit breaker; numerical grounding check + refusal for unrecorded facts (e.g. toss, weather, unlisted players). |
| **G1 — Horizontal Scaling** | Optional Redis Pub/Sub WS fanout | `ioredis` pub/sub (`krikbuzz:events`) with per-instance `origin` deduplication and automatic single-instance local fallback when `REDIS_URL` is unset. |
| **G2 — AI Innings Summary** | Auto-generated innings highlights | Grounded 1-line summary + 3 highlights broadcast at each innings break with cycle switcher. |
| **Bonus UX** | PWA, Voice AI, Wicket Alerts | Installable Web App Manifest + Service Worker (`sw.js`) offline scorecard cache, Web Speech API mic + read-aloud in **Ask AI**, and Browser Notification API + in-app **WICKET!** alerts. |

---

## Verified Test & Load Benchmark Results

Executed locally against Node.js backend + MongoDB Atlas (`server/`):

### 1. Automated Unit & M1–M6 Contract Suite (`npm test`)
- **Total:** `9/9 passed`, `0 failed` (`17.3s`)
  - **Core Unit Tests (`4/4`):** Prediction bucket contract, anti-hallucination numerical verifier (grounded pass + fabricated stats rejection), and WS ball payload formatter.
  - **M1–M6 Integration & Contract Tests (`5/5`):** Fan signup/RBAC `403`, Admin `/simulate` + REST & WS `?since=` ordered zero-duplicate replay, prediction over-start `409` lock + duplicate `409` guard + leaderboard, chat `422` moderation + `429` rate limit, and grounded Ask-the-Match + out-of-scope refusal.

### 2. 50-Client WebSocket Load & Replay Stress Test (`npm run test:load`)
- **Concurrent Connections:** `50/50` clients connected in **60.5 ms**
- **Live Fanout Delivery (`seq #5049`):** `50/50` clients (**100.0% delivery**)
- **End-to-End Latency (HTTP `/simulate` -> MongoDB Atlas write -> WS receipt):**
  - `min`: **582.92 ms** | `p50`: **585.42 ms** | `p95`: **586.80 ms** | `max`: **586.93 ms**
  - **50-Socket Fanout Spread (`max - min`):** **~4.0 ms**
- **Integrity:** `0` duplicate deliveries, `0` out-of-order deliveries
- **Reconnect Replay Stress (`10` dropped clients via `?since=`):** `10/10` clients verified ordered catch-up of missed balls

---

## Tech Stack

- **Frontend:** React 19, Vite, Tailwind CSS, Lucide Icons, Web Speech API, Service Worker PWA
- **Backend:** Node.js (ESM), Express, `ws` (WebSocket Server), Mongoose (MongoDB Atlas), `ioredis` (optional Redis Pub/Sub), JWT + bcryptjs
- **AI Layer:** Multi-model provider router (Groq & Gemini) with per-model cooldown circuit breakers, viewer-gated background generation, and deterministic fallback templates

---

## Local Setup

### Prerequisites
- Node.js `>= 20`
- MongoDB Atlas URI (or local MongoDB)
- Optional: `GROQ_API_KEY` and/or `GEMINI_API_KEY`, optional `REDIS_URL`

### 1. Clone & Install
```bash
git clone [https://github.com/17AnkitSingh17/krikbuzz-live.git](https://github.com/17AnkitSingh17/krikbuzz-live.git)
cd krikbuzz-live

cd server && npm install
cd ../client && npm install
```

### 2. Configure Environment Variables

**`server/.env`** (copy from `server/.env.example`):
```env
PORT=5000
MONGODB_URI=mongodb+srv://<user>:<pass>@<cluster>/krikbuzz-live
JWT_SECRET=your_strong_secret
CLIENT_ORIGIN=http://localhost:5173
SIMULATOR_INTERVAL_MS=2500

# Optional AI keys (deterministic fallback works even without keys)
GROQ_API_KEY=
GEMINI_API_KEY=

# Optional G1 horizontal WebSocket fanout (e.g. Upstash rediss://...)
REDIS_URL=
```

**`client/.env`** (copy from `client/.env.example`):
```env
VITE_API_URL=http://localhost:5000
```

### 3. Run Locally
```bash
# Terminal 1 — Backend (http://localhost:5000 & ws://localhost:5000/ws?matchId=demo)
cd server
npm run dev

# Terminal 2 — Frontend (http://localhost:5173)
cd client
npm run dev
```

### 4. Run Tests & Load Benchmark
With the backend running on port `5000`:
```bash
cd server
npm run test:unit       # Pure unit tests (no server needed)
npm test                # Full unit + M1–M6 contract suite
npm run test:load       # 50-client WS fanout & reconnect replay benchmark
```

---

## API & WebSocket Reference

| Method / Protocol | Endpoint | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/signup` | Public | Create a `fan` account and return JWT |
| `POST` | `/api/auth/login` | Public | Authenticate fan or admin |
| `GET` | `/api/auth/me` | Bearer | Verify current user session |
| `GET` | `/api/matches` | Public | List active matches with live scoreboards |
| `GET` | `/api/matches/:id` | Public | Full match snapshot, scorecard, recent balls, summaries |
| `GET` | `/api/matches/:id/balls?since=<seq>` | Public | Ordered REST ball replay after sequence number |
| `POST` | `/api/matches/:id/simulate` | Admin | Trigger next delivery (or custom 4/6/wicket/wide override) |
| `POST` | `/api/matches/:id/predictions` | Fan/Admin | Submit over prediction (`{ innings, over, bucket }`) |
| `GET` | `/api/matches/:id/predictions/me` | Fan/Admin | Fetch logged-in user's pending & scored predictions |
| `GET` | `/api/matches/:id/leaderboard` | Public | Live ranked prediction standings |
| `POST` | `/api/matches/:id/chat` | Fan/Admin | Rate-limited (`429`) & AI-moderated (`422`) fan chat message |
| `POST` | `/api/matches/:id/ask` | Public | Grounded "Ask the Match" Q&A with evidence & refusal guard |
| `WS` | `/ws?matchId=demo&since=<seq>` | Public | Real-time `ball`, `commentary_update`, `chat`, `leaderboard_update`, `innings_summary`, `match_reset` stream |

For full system design, concurrency guarantees, and anti-hallucination architecture, see [`ARCHITECTURE.md`](./ARCHITECTURE.md).

## AI Usage Log

- **Coding & Architecture Assistance:** Used AI assistants to accelerate React/Express boilerplate, WebSocket replay edge-case checks, automated test scaffolding (`node:test`), and documentation structuring.
- **Manual Engineering & Verification:** Designed and debugged the cricket state machine, per-match mutex locking, MongoDB Atlas deployment, Render/Vercel CORS & `wss://` wiring, and verified all 9 automated tests plus the 50-client WebSocket load test locally and in production Incognito mode.
- **Runtime AI in Product:** Used Groq (primary) and Gemini (fallback) exclusively for non-blocking ball commentary, innings summaries, chat toxicity moderation, and grounded "Ask the Match" Q&A—all backed by deterministic fallbacks and numerical anti-hallucination verification.