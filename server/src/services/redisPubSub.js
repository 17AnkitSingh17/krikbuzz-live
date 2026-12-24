import crypto from 'crypto';
import Redis from 'ioredis';

const INSTANCE_ID = crypto.randomUUID().slice(0, 8);
const CHANNEL = process.env.REDIS_CHANNEL || 'krikbuzz:events';

let pubClient = null;
let subClient = null;
let initialized = false;
let lastWarnAt = 0;

function logRedisWarning(label, err) {
  const now = Date.now();
  // Throttle error logs to avoid console spam if Redis is temporarily unreachable
  if (now - lastWarnAt > 15_000) {
    lastWarnAt = now;
    console.warn(`Redis Pub/Sub (${label}): ${err?.message || err}`);
  }
}

function createRedisClient(redisUrl, role) {
  const useTls = redisUrl.startsWith('rediss://');
  const client = new Redis(redisUrl, {
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
    retryStrategy(times) {
      return Math.min(times * 500, 10_000);
    },
    ...(useTls ? { tls: {} } : {}),
  });

  client.on('error', (err) => logRedisWarning(role, err));
  return client;
}

export function initRedisPubSub(onRemoteMessage) {
  if (initialized) return getPubSubStatus();

  const redisUrl = process.env.REDIS_URL?.trim();
  if (!redisUrl) {
    initialized = true;
    console.log(`WS Fanout mode: local single-instance (set REDIS_URL to enable Redis Pub/Sub)`);
    return getPubSubStatus();
  }

  pubClient = createRedisClient(redisUrl, 'pub');
  subClient = createRedisClient(redisUrl, 'sub');
  initialized = true;

  subClient.subscribe(CHANNEL, (err) => {
    if (err) {
      logRedisWarning('subscribe', err);
    } else {
      console.log(`Redis Pub/Sub active on "${CHANNEL}" (instance ${INSTANCE_ID})`);
    }
  });

  subClient.on('message', (channel, raw) => {
    if (channel !== CHANNEL) return;
    try {
      const parsed = JSON.parse(raw);
      // Ignore our own published messages (already delivered locally with zero extra hop)
      if (!parsed || parsed.origin === INSTANCE_ID) return;
      onRemoteMessage?.(parsed);
    } catch {
      // Ignore malformed payloads
    }
  });

  return getPubSubStatus();
}

export function publishMatchMessage(envelope) {
  if (!pubClient || pubClient.status !== 'ready') return false;

  const message = JSON.stringify({
    origin: INSTANCE_ID,
    ...envelope,
  });

  pubClient.publish(CHANNEL, message).catch((err) => {
    logRedisWarning('publish', err);
  });

  return true;
}

export function getPubSubStatus() {
  const configured = Boolean(process.env.REDIS_URL?.trim());
  const connected = Boolean(
    configured && pubClient?.status === 'ready' && subClient?.status === 'ready'
  );
  return {
    mode: configured ? 'redis' : 'local',
    connected,
    channel: CHANNEL,
    instanceId: INSTANCE_ID,
  };
}

export async function closeRedisPubSub() {
  initialized = false;
  const clients = [pubClient, subClient].filter(Boolean);
  pubClient = null;
  subClient = null;

  await Promise.all(
    clients.map(async (c) => {
      try {
        await c.quit();
      } catch {
        try {
          c.disconnect();
        } catch {
          // Ignore shutdown errors
        }
      }
    })
  );
}