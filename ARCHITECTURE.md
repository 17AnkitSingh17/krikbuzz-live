# Krikbuzz Live — System Architecture & Engineering Design

## 1. High-Level System Overview

```text
                       +-------------------------------------------+
                       |        React + Vite PWA Frontend          |
                       |  Scoreboard | Predictions | Chat | Ask AI |
                       |  Service Worker (sw.js) | Web Speech API  |
                       +---------------------+---------------------+
                                             |
                        REST (HTTPS + JWT)   |   WebSocket (WSS /ws?matchId=demo&since=)
                                             v
+----------------------------------------------------------------------------------------+
|                             Node.js + Express + ws Server                              |
|                                                                                        |
|  +-----------------------+    +------------------------+    +-----------------------+  |
|  |   Ball Simulator      |    |    WebSocket Hub       |    |   AI Match Service    |  |
|  |  - Per-match mutex    |--->|  - Match rooms map     |<---|  - Async commentary   |  |
|  |  - Monotonic seq      |    |  - 300-ball RAM cache  |    |  - Ask-the-Match RAG  |  |
|  |  - Cricket state      |    |  - Replay liveBuffer   |    |  - Number verifier    |  |
|  |  - Over auto-scorer   |    |  - 30s ping heartbeat  |    |  - Groq/Gemini router |  |
|  +-----------+-----------+    +-----------+------------+    +-----------+-----------+  |
|              |                            |                             |              |
+--------------+----------------------------+-----------------------------+--------------+
               |                            |                             |
               v                            v                             v
   +-----------------------+    +------------------------+    +-----------------------+
   |     MongoDB Atlas     |    | Redis Pub/Sub (Opt G1) |    |   LLM Providers       |
   |  - Match / Ball       |    |  - Channel:            |    |  - Groq (primary)     |
   |  - User / ChatMessage |    |    krikbuzz:events     |    |  - Gemini (fallback)  |
   |  - Prediction (unique)|    |  - Origin dedup ID     |    |  - 10m 429 cooldown   |
   +-----------------------+    +------------------------+    +-----------------------+
```

---

## 2. Core Reliability & Concurrency Decisions

### A. Ordered, Zero-Duplicate WebSocket Reconnect Replay (`M3`)
Replaying missed events while live balls continue arriving creates a classic race condition (missed or duplicated sequence numbers). Krikbuzz Live solves this in `server/src/ws/wsHub.js`:
1. Every persisted ball receives a strictly monotonic sequence number (`seq`).
2. When a client connects with `?since=<lastSeq>`, the server sets `ws.replaying = true` and queues any concurrent live broadcasts into `ws.liveBuffer`.
3. Historical missed balls (`seq > since`) are served first from the 300-ball in-memory ring cache (falling back to MongoDB if the gap exceeds cache depth), emitting only where `ball.seq > ws.lastSentSeq`.
4. `ws.liveBuffer` is sorted ascending by `seq` and flushed with the same `seq > ws.lastSentSeq` guard before clearing `ws.replaying = false`.
5. Result: **strictly ascending delivery with zero gaps and zero duplicates**, verified under the 50-client load & reconnect benchmark.

### B. Atomic Prediction Locking & Auto-Scoring (`M4`)
- **Pre-Over Lock:** Before inserting a prediction, the controller validates match status, innings progression, and checks `Ball.exists({ matchId, cycle, innings, over })`. Once even a wide/no-ball starts an over, predictions lock with HTTP `409`.
- **Duplicate Prevention:** A MongoDB compound unique index on `{ matchId, cycle, userId, innings, over }` guarantees atomically that concurrent double-clicks or parallel requests cannot create two picks for the same over (`11000` -> HTTP `409`).
- **Auto-Scoring:** When the 6th legal delivery completes an over (or an innings finishes early), `predictionService` computes actual over runs, maps them to `0-5`, `6-10`, or `11+`, scores all pending picks in that over, and pushes a `leaderboard_update` WS event.

### C. Per-Match Serialization Lock (`M2`)
`ballSimulator.js` wraps every automated tick and manual Admin `/simulate` call inside `withMatchLock(matchId, fn)`. This prevents concurrent sequence collisions, double-wicket bugs, or innings-transition race conditions even during rapid Admin `Burst x3` triggers.

### D. Abuse Protection Order in Fan Chat (`M5`)
Incoming chat messages pass through:
1. **JWT Auth** -> identifies the user.
2. **Sliding-Window Rate Limiter (`5 msgs / 10s`)** -> runs *before* AI moderation so abusive spam cannot exhaust LLM quota (`429` with `retryAfterSeconds`).
3. **AI + Rule Moderation** -> blocks toxic/abusive text with `422` before database persistence or WebSocket broadcast.

---

## 3. Non-Blocking & Anti-Hallucination AI Pipeline (`M6` & `G2`)

### A. Non-Blocking Commentary
Ball persistence and WebSocket delivery (`type: 'ball'`) happen immediately with a deterministic cricket line so sub-second score latency is never blocked by LLM round-trips. In parallel (and only when `connectedClients > 0` to protect API quota), `aiMatchService` generates a 1-line broadcast upgrade, updates MongoDB + the WS ring cache, and broadcasts a lightweight `commentary_update` patch.

### B. Multi-Model Rotation & Circuit Breaker
`llmService.js` rotates across configured Groq and Gemini models. If any model returns HTTP `429` or `5xx`, it enters a 10-minute cooldown map and execution seamlessly falls through to the next healthy model—and finally to deterministic cricket templates if all external LLM quotas are exhausted.

### C. Grounded "Ask the Match" Guardrail
1. **Fact Snapshot:** Live match facts (score, overs, run rate, target, batters, bowlers, recent balls) are computed directly from stored MongoDB `Ball` records.
2. **Scope Check:** Out-of-scope queries (toss, pitch report, weather, players not in the match record) are refused cleanly instead of guessing.
3. **Post-Generation Numerical Verification (`verifyGroundedNumbers`):** Every number in the LLM's draft response is checked against the live facts payload. If any ungrounded/invented statistic is detected, the response is rejected and replaced with a verified deterministic answer citing exact evidence.

---

## 4. Horizontal Scaling via Redis Pub/Sub (`G1`)

`server/src/services/redisPubSub.js` decouples WebSocket fanout from single-process memory:
- **When `REDIS_URL` is unset:** Operates in zero-dependency `local` mode.
- **When `REDIS_URL` is set (e.g. Upstash TLS `rediss://`):** Each server instance generates a unique `instanceId`, delivers events immediately to its local sockets, and publishes an envelope to `krikbuzz:events`. Peer instances receive the message, ignore messages matching their own `origin`, update their local replay caches, and fan out to their connected sockets.

---

## 5. Offline Resilience & PWA (`Bonus`)
- `client/public/sw.js` caches the app shell (`index.html`, `manifest.webmanifest`, `icon.svg`) and applies a **network-first with cache fallback** strategy for `/api/matches*`, allowing fans to view the last synced scorecard even when offline.
- Once connectivity returns, `useMatchLive.js` automatically reconnects with `?since=<lastSeq>` to replay every missed delivery.

## 6. Data Model (MongoDB Atlas / Mongoose)

| Collection | Key Fields | Critical Indexes & Purpose |
| :--- | :--- | :--- |
| `users` | `name`, `email`, `passwordHash`, `role` (`fan` \| `admin`) | Unique index on `email`; powers JWT auth and Admin RBAC. |
| `matches` | `matchId`, `cycle`, `status`, `innings`, `score`, `wickets`, `overs`, `lastSeq`, `summaries[]` | Unique index on `matchId`; tracks always-live match state and cycle progression. |
| `balls` | `matchId`, `cycle`, `seq`, `innings`, `over`, `ballInOver`, `batsman`, `bowler`, `totalRuns`, `isWicket`, `commentary` | Compound unique/sorted index on `{ matchId, seq }` for fast `?since=<seq>` replay and live scorecard computation. |
| `predictions` | `matchId`, `cycle`, `userId`, `innings`, `over`, `bucket` (`0-5`\|`6-10`\|`11+`), `status`, `points` | Compound unique index on `{ matchId, cycle, userId, innings, over }` to enforce atomic 1-pick-per-over. |
| `chatmessages` | `matchId`, `userId`, `userName`, `text`, `createdAt` | Indexed on `{ matchId, createdAt: -1 }` for fast room hydration; written only after passing rate limit and moderation. |

---

## 7. Key Engineering Trade-offs

- **Native `ws` + Monotonic `seq` vs. Socket.io:** Chose raw `ws` for minimal framing overhead, explicit control over `liveBuffer` reconnect replay, and direct compatibility with standard WebSocket load scripts (`~4 ms` fanout spread across 50 clients).
- **In-Memory 300-Ball Ring Cache + MongoDB Fallback vs. Kafka:** Keeps typical reconnect replays sub-millisecond in RAM without extra infrastructure cost, while still guaranteeing full durability via MongoDB if a client disconnects for >300 balls.
- **Rate Limiter Before AI Moderation (`M5`):** Running the `5 msgs / 10s` sliding window *before* calling the LLM moderation API prevents spam floods from draining external API quotas.
- **Non-Blocking Commentary Patches (`M6`):** Delivering the ball immediately with a deterministic line and patching AI commentary asynchronously via `commentary_update` ensures LLM latency never stalls live scoreboard updates.
- **Optional Redis Pub/Sub (`G1`):** Keeps single-instance deployment zero-config on Render free tier while enabling horizontal multi-node WebSocket fanout simply by setting `REDIS_URL`.
- **Free-Tier Hosting Trade-off:** Render's free web service spins down after inactivity (introducing a ~30–50s cold start on the first wake-up request), while MongoDB Atlas M0 and Vercel keep the app persistently reachable without manual intervention.