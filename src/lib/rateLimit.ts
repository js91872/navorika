// Simple in-memory rate limiting (for API routes)

interface RateLimitStore {
  [key: string]: {
    count: number;
    resetAt: number;
  };
}

const store: RateLimitStore = {};
const DEFAULT_LIMIT = 100;
const DEFAULT_WINDOW = 60 * 1000; // 1 minute
const MAX_STORE_ENTRIES = 1000;

function pruneExpired(now: number): void {
  const keys = Object.keys(store);
  if (keys.length <= MAX_STORE_ENTRIES) return;
  for (const key of keys) {
    if (now > store[key].resetAt) {
      delete store[key];
    }
  }
}

export function rateLimit(
  identifier: string,
  limit: number = DEFAULT_LIMIT,
  windowMs: number = DEFAULT_WINDOW
): { success: boolean; remaining: number; resetAt: number } {
  const now = Date.now();
  pruneExpired(now);
  const record = store[identifier] || { count: 0, resetAt: now + windowMs };
  
  // Reset if window expired
  if (now > record.resetAt) {
    record.count = 0;
    record.resetAt = now + windowMs;
  }
  
  record.count++;
  store[identifier] = record;
  
  return {
    success: record.count <= limit,
    remaining: Math.max(0, limit - record.count),
    resetAt: record.resetAt,
  };
}

export function getRateLimitRetryAfterSeconds(resetAt: number, now = Date.now()): number {
  return Math.max(1, Math.ceil((resetAt - now) / 1000));
}

export function clearRateLimit(identifier: string): void {
  delete store[identifier];
}
