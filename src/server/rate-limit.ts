import "server-only";

/**
 * Minimal in-memory fixed-window limiter. Best effort: counts are per server instance
 * (good enough to slow brute force on a small site; documented in SETUP.md).
 */
const g = globalThis as unknown as { __cfRate?: Map<string, { n: number; reset: number }> };
const buckets = (g.__cfRate ??= new Map());

export function rateLimit(key: string, limit: number, windowMs: number, nowMs = Date.now()): { ok: boolean; retryAfterSec: number } {
  if (buckets.size > 5000) for (const [k, v] of buckets) if (v.reset <= nowMs) buckets.delete(k);
  const b = buckets.get(key);
  if (!b || b.reset <= nowMs) {
    buckets.set(key, { n: 1, reset: nowMs + windowMs });
    return { ok: true, retryAfterSec: 0 };
  }
  b.n += 1;
  return b.n <= limit ? { ok: true, retryAfterSec: 0 } : { ok: false, retryAfterSec: Math.ceil((b.reset - nowMs) / 1000) };
}

export function resetRateLimits() {
  buckets.clear();
}

/** True when `key` already used up `limit` in its current window (does not count this call). */
export function isRateLimited(key: string, limit: number, nowMs = Date.now()): { limited: boolean; retryAfterSec: number } {
  const b = buckets.get(key);
  if (!b || b.reset <= nowMs) return { limited: false, retryAfterSec: 0 };
  return { limited: b.n >= limit, retryAfterSec: Math.ceil((b.reset - nowMs) / 1000) };
}
