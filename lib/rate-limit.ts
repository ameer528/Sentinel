// Simple in-memory attempt limiter. On serverless hosting each server instance keeps its own count,
// so this slows down guessing but is not a complete defence. Strong passwords and scrypt do the heavy lifting.

export function createLimiter(max: number, windowMs: number) {
  const hits = new Map<string, number[]>();
  return {
    hit(key: string, now: number = Date.now()) {
      if (hits.size > 5000) hits.clear(); // keep memory bounded
      const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
      if (recent.length >= max) {
        hits.set(key, recent);
        return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((windowMs - (now - recent[0])) / 1000)) };
      }
      recent.push(now);
      hits.set(key, recent);
      return { allowed: true, retryAfterSec: 0 };
    },
    reset(key: string) {
      hits.delete(key);
    },
  };
}
