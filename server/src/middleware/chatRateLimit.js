const WINDOW_MS = 10_000;
const MAX_MESSAGES = 5;

// Map<userId, number[]> storing timestamps within the 10-second sliding window
const userMessageTimestamps = new Map();

export function resetChatRateLimit(userId) {
  if (userId) {
    userMessageTimestamps.delete(String(userId));
  } else {
    userMessageTimestamps.clear();
  }
}

export function chatRateLimit(req, res, next) {
  const userId = req.user?._id?.toString() || req.ip;
  const now = Date.now();

  const existing = userMessageTimestamps.get(userId) || [];
  const recent = existing.filter((ts) => now - ts < WINDOW_MS);

  if (recent.length >= MAX_MESSAGES) {
    const oldestInWindow = recent[0];
    const retryAfterMs = Math.max(100, WINDOW_MS - (now - oldestInWindow));
    const retryAfterSec = Math.ceil(retryAfterMs / 1000);

    res.setHeader('Retry-After', String(retryAfterSec));
    return res.status(429).json({
      error: `Rate limit exceeded: maximum ${MAX_MESSAGES} messages per 10 seconds`,
      retryAfterSeconds: retryAfterSec,
    });
  }

  recent.push(now);
  userMessageTimestamps.set(userId, recent);
  next();
}