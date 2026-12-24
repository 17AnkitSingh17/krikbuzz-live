import { WebSocketServer, WebSocket } from 'ws';
import { Ball } from '../models/Ball.js';
import {
  initRedisPubSub,
  publishMatchMessage,
  closeRedisPubSub,
  getPubSubStatus,
} from '../services/redisPubSub.js';

const MAX_CACHE_BALLS = 300;

// Map<matchId, Set<WebSocket>>
const matchRooms = new Map();
// Map<matchId, Array<PlainBall>> for ultra-fast 50+ client reconnect replay
const recentBallsCache = new Map();

let wss = null;
let heartbeatTimer = null;

function getRoom(matchId) {
  if (!matchRooms.has(matchId)) {
    matchRooms.set(matchId, new Set());
  }
  return matchRooms.get(matchId);
}

export async function warmBallCache(matchId = 'demo') {
  const recent = await Ball.find({ matchId })
    .sort({ seq: -1 })
    .limit(MAX_CACHE_BALLS)
    .lean();
  recent.reverse();
  recentBallsCache.set(matchId, recent);
}

export function appendBallToCache(matchId, ballObj) {
  const plain = typeof ballObj.toObject === 'function' ? ballObj.toObject() : ballObj;
  let arr = recentBallsCache.get(matchId);
  if (!arr) {
    arr = [];
    recentBallsCache.set(matchId, arr);
  }
  if (arr.length === 0 || plain.seq > arr[arr.length - 1].seq) {
    arr.push(plain);
    if (arr.length > MAX_CACHE_BALLS) {
      arr.shift();
    }
  }
}

export function updateBallCommentaryInCache(matchId, seq, commentary) {
  const arr = recentBallsCache.get(matchId);
  if (!arr) return;
  const found = arr.find((b) => b.seq === seq);
  if (found) found.commentary = commentary;
}

async function getMissedBalls(matchId, sinceSeq) {
  const cached = recentBallsCache.get(matchId);
  if (cached && cached.length > 0 && cached[0].seq <= sinceSeq + 1) {
    return cached.filter((b) => b.seq > sinceSeq);
  }

  return Ball.find({
    matchId,
    seq: { $gt: sinceSeq },
  })
    .sort({ seq: 1 })
    .limit(500)
    .lean();
}

export function formatBallWsMessage(ballObj, scoreboard = null, isReplay = false) {
  const b = typeof ballObj.toObject === 'function' ? ballObj.toObject() : ballObj;
  return {
    type: 'ball',
    seq: b.seq,
    replayed: isReplay,
    matchId: b.matchId,
    cycle: b.cycle,
    innings: b.innings,
    over: b.over,
    ballInOver: b.ballInOver,
    overBallLabel: b.overBallLabel,
    battingTeam: b.battingTeam,
    bowlingTeam: b.bowlingTeam,
    batsman: b.batsman,
    bowler: b.bowler,
    runsOffBat: b.runsOffBat,
    extras: b.extras,
    runs: b.totalRuns,
    totalRuns: b.totalRuns,
    extraType: b.extraType,
    isLegal: b.isLegal,
    isWicket: b.isWicket,
    wicketType: b.wicketType,
    dismissedBatter: b.dismissedBatter,
    commentary: b.commentary || '',
    scoreAfterBall: b.scoreAfterBall || null,
    ball: b,
    ...(scoreboard ? { scoreboard } : {}),
  };
}

function safeSend(ws, payloadStr) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(payloadStr);
  }
}

function deliverBallToLocalSockets(matchId, ballObj, scoreboard = null) {
  appendBallToCache(matchId, ballObj);

  const room = matchRooms.get(matchId);
  if (!room || room.size === 0) return;

  const msg = formatBallWsMessage(ballObj, scoreboard, false);
  const serialized = JSON.stringify(msg);

  for (const ws of room) {
    if (ws.readyState !== WebSocket.OPEN) continue;

    if (ws.replaying) {
      ws.liveBuffer.push({ seq: msg.seq, serialized });
    } else if (msg.seq > ws.lastSentSeq) {
      safeSend(ws, serialized);
      ws.lastSentSeq = msg.seq;
    }
  }
}

function deliverEventToLocalSockets(matchId, payload) {
  if (payload?.type === 'commentary_update' && payload.seq && payload.commentary) {
    updateBallCommentaryInCache(matchId, payload.seq, payload.commentary);
  }

  const room = matchRooms.get(matchId);
  if (!room || room.size === 0) return;

  const serialized = JSON.stringify(payload);
  for (const ws of room) {
    safeSend(ws, serialized);
  }
}

export function initWebSocketHub(httpServer) {
  wss = new WebSocketServer({ noServer: true });

  // G1: Wire optional Redis Pub/Sub for horizontal multi-instance fanout
  initRedisPubSub((remote) => {
    if (remote.kind === 'ball' && remote.matchId && remote.ball) {
      deliverBallToLocalSockets(remote.matchId, remote.ball, remote.scoreboard || null);
    } else if (remote.kind === 'event' && remote.matchId && remote.payload) {
      deliverEventToLocalSockets(remote.matchId, remote.payload);
    }
  });

  httpServer.on('upgrade', (request, socket, head) => {
    try {
      const url = new URL(request.url, `http://${request.headers.host || 'localhost'}`);
      if (url.pathname !== '/ws') {
        socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
        socket.destroy();
        return;
      }

      const matchId = url.searchParams.get('matchId') || 'demo';
      const sinceRaw = url.searchParams.get('since');
      const hasSince = sinceRaw !== null && sinceRaw !== '';
      const parsedSince = hasSince ? Number(sinceRaw) : null;
      const sinceSeq = parsedSince !== null && !Number.isNaN(parsedSince) ? parsedSince : null;

      wss.handleUpgrade(request, socket, head, (ws) => {
        ws.matchId = matchId;
        ws.sinceSeq = sinceSeq;
        ws.isAlive = true;
        ws.replaying = false;
        ws.liveBuffer = [];
        ws.lastSentSeq = sinceSeq ?? -1;

        wss.emit('connection', ws, request);
      });
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', async (ws) => {
    const { matchId, sinceSeq } = ws;
    const room = getRoom(matchId);

    // Hold any concurrent live broadcast in liveBuffer while replay runs
    if (sinceSeq !== null) {
      ws.replaying = true;
    }
    room.add(ws);

    ws.on('pong', () => {
      ws.isAlive = true;
    });

    ws.on('close', () => {
      room.delete(ws);
      if (room.size === 0) {
        matchRooms.delete(matchId);
      }
    });

    ws.on('error', () => {
      room.delete(ws);
    });

    if (sinceSeq !== null) {
      try {
        const missedBalls = await getMissedBalls(matchId, sinceSeq);

        for (const ball of missedBalls) {
          if (ws.readyState !== WebSocket.OPEN) break;
          if (ball.seq > ws.lastSentSeq) {
            safeSend(ws, JSON.stringify(formatBallWsMessage(ball, null, true)));
            ws.lastSentSeq = ball.seq;
          }
        }

        // Flush buffered live balls in strict ascending seq order with zero duplicates
        ws.liveBuffer.sort((a, b) => a.seq - b.seq);
        for (const item of ws.liveBuffer) {
          if (ws.readyState !== WebSocket.OPEN) break;
          if (item.seq > ws.lastSentSeq) {
            safeSend(ws, item.serialized);
            ws.lastSentSeq = item.seq;
          }
        }
      } catch (err) {
        console.error('WS replay error:', err.message);
      } finally {
        ws.liveBuffer = [];
        ws.replaying = false;
      }
    }
  });

  heartbeatTimer = setInterval(() => {
    if (!wss) return;
    for (const ws of wss.clients) {
      if (ws.isAlive === false) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
  }, 30000);

  return wss;
}

export function broadcastBallLocal(matchId, ballObj, scoreboard = null) {
  const plain = typeof ballObj.toObject === 'function' ? ballObj.toObject() : ballObj;
  deliverBallToLocalSockets(matchId, plain, scoreboard);
  publishMatchMessage({ kind: 'ball', matchId, ball: plain, scoreboard });
}

export function broadcastEventLocal(matchId, payload) {
  deliverEventToLocalSockets(matchId, payload);
  publishMatchMessage({ kind: 'event', matchId, payload });
}

export function getConnectedClientsCount(matchId) {
  if (matchId) return matchRooms.get(matchId)?.size || 0;
  let total = 0;
  for (const room of matchRooms.values()) total += room.size;
  return total;
}

export { getPubSubStatus };

export async function closeWebSocketHub() {
  if (heartbeatTimer) clearInterval(heartbeatTimer);
  if (wss) wss.close();
  await closeRedisPubSub();
}