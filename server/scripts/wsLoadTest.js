import WebSocket from 'ws';

const BASE_URL = (process.env.TEST_API_URL || 'http://localhost:5000').replace(/\/+$/, '');
const WS_BASE = BASE_URL.replace(/^http/i, 'ws');
const CLIENT_COUNT = Number(process.env.WS_CLIENTS || 50);

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[idx];
}

async function apiPost(path, body, token) {
  const res = await fetch(`${BASE_URL}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${path} failed (${res.status}): ${data.error || ''}`);
  return data;
}

async function runLoadTest() {
  console.log(`\n=== Krikbuzz Live — ${CLIENT_COUNT}-Client WebSocket Load Test ===`);
  console.log(`Target: ${WS_BASE}/ws?matchId=demo\n`);

  // 1. Login as Admin to trigger deterministic probe ball
  const { token: adminToken } = await apiPost('/api/auth/login', {
    email: 'admin@krikbuzz.live',
    password: 'Admin@123',
  });

  // 2. Open 50 concurrent WebSocket clients
  const connectStart = performance.now();
  const clients = [];
  const arrivalMap = new Map(); // seq -> Array<latencyMs>
  const perClientSeqs = new Map(); // clientIndex -> Array<seq>

  await Promise.all(
    Array.from({ length: CLIENT_COUNT }, (_, idx) => {
      return new Promise((resolve, reject) => {
        const ws = new WebSocket(`${WS_BASE}/ws?matchId=demo`);
        perClientSeqs.set(idx, []);

        const timeout = setTimeout(() => reject(new Error(`Client #${idx} connect timeout`)), 8000);

        ws.on('open', () => {
          clearTimeout(timeout);
          clients.push(ws);
          resolve();
        });

        ws.on('message', (raw) => {
          const now = performance.now();
          let msg;
          try {
            msg = JSON.parse(raw.toString());
          } catch {
            return;
          }
          if (msg.type === 'ball') {
            perClientSeqs.get(idx).push(msg.seq);
            if (!arrivalMap.has(msg.seq)) arrivalMap.set(msg.seq, []);
            arrivalMap.get(msg.seq).push(now);
          }
        });

        ws.on('error', (err) => {
          clearTimeout(timeout);
          reject(err);
        });
      });
    })
  );

  const connectMs = (performance.now() - connectStart).toFixed(1);
  console.log(`[1] Connected ${clients.length}/${CLIENT_COUNT} concurrent WS clients in ${connectMs} ms`);

  // 3. Trigger a controlled ball and measure fanout latency across all 50 clients
  const triggerTime = performance.now();
  const simRes = await apiPost('/api/matches/demo/simulate', {}, adminToken);
  const targetSeq = simRes?.ball?.seq ?? simRes?.seq;

  // Wait up to 2.5s for all 50 clients to receive targetSeq
  const waitDeadline = Date.now() + 2500;
  while (Date.now() < waitDeadline) {
    if ((arrivalMap.get(targetSeq)?.length || 0) >= CLIENT_COUNT) break;
    await new Promise((r) => setTimeout(r, 25));
  }

  const timestamps = arrivalMap.get(targetSeq) || [];
  const latencies = timestamps
    .map((t) => Math.max(0, Number((t - triggerTime).toFixed(2))))
    .sort((a, b) => a - b);

  // Check duplicates and ordering across all clients
  let duplicateClients = 0;
  let outOfOrderClients = 0;
  for (const seqs of perClientSeqs.values()) {
    if (new Set(seqs).size !== seqs.length) duplicateClients += 1;
    for (let i = 1; i < seqs.length; i += 1) {
      if (seqs[i] <= seqs[i - 1]) {
        outOfOrderClients += 1;
        break;
      }
    }
  }

  console.log(`[2] Live Fanout for seq #${targetSeq}:`);
  console.log(`    - Delivery rate : ${latencies.length}/${CLIENT_COUNT} clients (${((latencies.length / CLIENT_COUNT) * 100).toFixed(1)}%)`);
  console.log(`    - Latency min   : ${latencies[0] ?? 0} ms`);
  console.log(`    - Latency p50   : ${percentile(latencies, 50)} ms`);
  console.log(`    - Latency p95   : ${percentile(latencies, 95)} ms`);
  console.log(`    - Latency max   : ${latencies[latencies.length - 1] ?? 0} ms`);
  console.log(`    - Duplicates    : ${duplicateClients} clients`);
  console.log(`    - Out-of-order  : ${outOfOrderClients} clients`);

  // 4. Reconnect Replay stress test: disconnect 10 clients, emit 2 balls, reconnect with ?since=
  const replayClientsCount = Math.min(10, clients.length);
  for (let i = 0; i < replayClientsCount; i += 1) {
    clients[i].close();
  }

  const b1 = await apiPost('/api/matches/demo/simulate', {}, adminToken);
  const b2 = await apiPost('/api/matches/demo/simulate', {}, adminToken);
  const expectedSeqs = [b1?.ball?.seq ?? b1?.seq, b2?.ball?.seq ?? b2?.seq];

  let replaySuccess = 0;
  await Promise.all(
    Array.from({ length: replayClientsCount }, () => {
      return new Promise((resolve) => {
        const ws = new WebSocket(`${WS_BASE}/ws?matchId=demo&since=${targetSeq}`);
        const got = [];
        const timer = setTimeout(() => {
          ws.close();
          const hasAll = expectedSeqs.every((s) => got.includes(s));
          const ordered = got.every((val, idx) => idx === 0 || val > got[idx - 1]);
          if (hasAll && ordered) replaySuccess += 1;
          resolve();
        }, 1200);

        ws.on('message', (raw) => {
          const msg = JSON.parse(raw.toString());
          if (msg.type === 'ball') got.push(msg.seq);
        });
        ws.on('error', () => {
          clearTimeout(timer);
          resolve();
        });
      });
    })
  );

  console.log(`[3] Reconnect Replay (?since=${targetSeq} -> missed seqs ${expectedSeqs.join(', ')}):`);
  console.log(`    - Replay pass   : ${replaySuccess}/${replayClientsCount} clients verified ordered catch-up\n`);

  // Clean shutdown
  for (const ws of clients) {
    try {
      ws.close();
    } catch {
      // Ignore
    }
  }

  const passed =
    latencies.length === CLIENT_COUNT &&
    duplicateClients === 0 &&
    outOfOrderClients === 0 &&
    replaySuccess === replayClientsCount;

  if (!passed) {
    console.error('LOAD TEST FAILED — check metrics above.');
    process.exit(1);
  }

  console.log('LOAD TEST PASSED (100% delivery, zero duplicates, ordered replay).\n');
  process.exit(0);
}

runLoadTest().catch((err) => {
  console.error('Load test error:', err.message);
  process.exit(1);
});