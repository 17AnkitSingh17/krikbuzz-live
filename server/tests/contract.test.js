import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';

const BASE_URL = (process.env.TEST_API_URL || 'http://localhost:5000').replace(/\/+$/, '');
const WS_BASE = BASE_URL.replace(/^http/i, 'ws');

async function req(path, { method = 'GET', body, token } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

describe('Krikbuzz Live — M1–M6 Integration & Contract Tests', () => {
  let fanToken = '';
  let adminToken = '';

  it('M1: Fan signup, /me verification, and Admin RBAC enforcement', async () => {
    const uniqueEmail = `contract_fan_${Date.now()}@krikbuzz.test`;
    const signup = await req('/api/auth/signup', {
      method: 'POST',
      body: { name: 'Contract Fan', email: uniqueEmail, password: 'Password@123' },
    });
    assert.equal(signup.status, 201);
    assert.ok(signup.data.token);
    assert.equal(signup.data.user.role, 'fan');
    fanToken = signup.data.token;

    const me = await req('/api/auth/me', { token: fanToken });
    assert.equal(me.status, 200);
    assert.equal(me.data.user.email, uniqueEmail);

    // Fan must NOT be allowed to trigger admin /simulate
    const forbidden = await req('/api/matches/demo/simulate', {
      method: 'POST',
      token: fanToken,
      body: {},
    });
    assert.equal(forbidden.status, 403);

    // Admin login succeeds
    const adminLogin = await req('/api/auth/login', {
      method: 'POST',
      body: { email: 'admin@krikbuzz.live', password: 'Admin@123' },
    });
    assert.equal(adminLogin.status, 200);
    assert.equal(adminLogin.data.user.role, 'admin');
    adminToken = adminLogin.data.token;
  });

  it('M2 & M3: Admin simulate + REST /balls?since= + WS ordered replay with zero duplicates', async () => {
    const snap = await req('/api/matches/demo');
    assert.equal(snap.status, 200);
    assert.ok(snap.data.scoreboard);

    const startSeq = snap.data.scoreboard.lastSeq || 0;

    // Trigger 2 balls via Admin endpoint while disconnected from WS
    const sim1 = await req('/api/matches/demo/simulate', {
      method: 'POST',
      token: adminToken,
      body: {},
    });
    assert.equal(sim1.status, 201);

    const sim2 = await req('/api/matches/demo/simulate', {
      method: 'POST',
      token: adminToken,
      body: {},
    });
    assert.equal(sim2.status, 201);

    // REST replay contract
    const restReplay = await req(`/api/matches/demo/balls?since=${startSeq}`);
    assert.equal(restReplay.status, 200);
    assert.ok(Array.isArray(restReplay.data.balls));
    assert.ok(restReplay.data.balls.length >= 2);
    for (let i = 1; i < restReplay.data.balls.length; i += 1) {
      assert.ok(restReplay.data.balls[i].seq > restReplay.data.balls[i - 1].seq);
    }

    // WS ?since= replay contract (strict ascending seq, zero duplicates)
    const receivedSeqs = await new Promise((resolve, reject) => {
      const seqs = [];
      const ws = new WebSocket(`${WS_BASE}/ws?matchId=demo&since=${startSeq}`);
      const timer = setTimeout(() => {
        ws.close();
        resolve(seqs);
      }, 1500);

      ws.on('message', (raw) => {
        const msg = JSON.parse(raw.toString());
        if (msg.type === 'ball') seqs.push(msg.seq);
      });
      ws.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });

    assert.ok(receivedSeqs.length >= 2, `Expected >=2 replayed balls, got ${receivedSeqs.length}`);
    assert.equal(new Set(receivedSeqs).size, receivedSeqs.length, 'Duplicate seq detected in WS replay');
    for (let i = 1; i < receivedSeqs.length; i += 1) {
      assert.ok(receivedSeqs[i] > receivedSeqs[i - 1], 'WS replay seq out of order');
    }
  });

  it('M4: Predictions enforce over-start lock, atomic 1-pick-per-over, and leaderboard endpoint', async () => {
    let snap = await req('/api/matches/demo');
    let sb = snap.data.scoreboard;

    // If match is on final over of Inn 2 or completed, advance a few balls into fresh cycle
    if (sb.status === 'completed' || (sb.innings === 2 && sb.currentOver >= sb.oversPerInnings)) {
      for (let i = 0; i < 8; i += 1) {
        await req('/api/matches/demo/simulate', { method: 'POST', token: adminToken, body: {} });
      }
      snap = await req('/api/matches/demo');
      sb = snap.data.scoreboard;
    }

    // Over 1 of Innings 1 is already started/completed -> must return 409 lock
    if (sb.balls?.length > 0 || sb.innings > 1 || sb.overs !== '0.0') {
      const lockedRes = await req('/api/matches/demo/predictions', {
        method: 'POST',
        token: fanToken,
        body: { innings: 1, over: 1, bucket: '6-10' },
      });
      assert.equal(lockedRes.status, 409);
    }

    // Target Inn 2 Over 5 (open whenever match is in Inn 1 or early Inn 2)
    const targetOver = sb.oversPerInnings || 5;
    const pick = await req('/api/matches/demo/predictions', {
      method: 'POST',
      token: fanToken,
      body: { innings: 2, over: targetOver, bucket: '6-10' },
    });
    assert.equal(pick.status, 201);
    assert.equal(pick.data.prediction.status, 'pending');

    // Duplicate pick for same over must be rejected with 409
    const dup = await req('/api/matches/demo/predictions', {
      method: 'POST',
      token: fanToken,
      body: { innings: 2, over: targetOver, bucket: '11+' },
    });
    assert.equal(dup.status, 409);

    const lb = await req('/api/matches/demo/leaderboard');
    assert.equal(lb.status, 200);
    assert.ok(Array.isArray(lb.data.leaderboard));
  });

it('M5: Realtime chat enforces AI moderation (422) and 5 msgs / 10s rate limit (429)', async () => {
    // Separate fan account so the 422 test does not consume the rate-limit bucket below
    const modFan = await req('/api/auth/signup', {
      method: 'POST',
      body: {
        name: 'Mod Check Fan',
        email: `mod_fan_${Date.now()}@krikbuzz.test`,
        password: 'Password@123',
      },
    });
    assert.equal(modFan.status, 201);

    // Toxic message must return 422
    const toxic = await req('/api/matches/demo/chat', {
      method: 'POST',
      token: modFan.data.token,
      body: { text: 'You are a stupid idiot, shut up and get lost, total trash!' },
    });
    assert.equal(toxic.status, 422);

    // Fresh bucket on fanToken: 5 clean messages allowed, 6th within 10s must return 429
    let rateLimited = false;
    for (let i = 1; i <= 6; i += 1) {
      const r = await req('/api/matches/demo/chat', {
        method: 'POST',
        token: fanToken,
        body: { text: `Great shot number ${i}, what a thriller!` },
      });
      if (i <= 5) {
        assert.equal(r.status, 201, `Expected 201 on clean message #${i}, got ${r.status}`);
      } else {
        assert.equal(r.status, 429, `Expected 429 on 6th rapid message, got ${r.status}`);
        rateLimited = true;
      }
    }
    assert.equal(rateLimited, true);
  });

  it('M6: Grounded Ask-the-Match cites live evidence and refuses out-of-scope questions', async () => {
    const liveAsk = await req('/api/matches/demo/ask', {
      method: 'POST',
      body: { question: 'Who is the top scorer so far and what is the current score?' },
    });
    assert.equal(liveAsk.status, 200);
    assert.equal(liveAsk.data.grounded, true);
    assert.equal(liveAsk.data.refused, false);
    assert.ok(liveAsk.data.evidence);

    const outOfScope = await req('/api/matches/demo/ask', {
      method: 'POST',
      body: { question: 'Who won the toss and what is the stadium weather?' },
    });
    assert.equal(outOfScope.status, 200);
    assert.equal(outOfScope.data.refused, true);
  });
});