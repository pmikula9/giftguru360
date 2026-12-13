/**
 * In-memory throttle for register and login.
 * Blunts password guessing on a single instance. Not a global lock.
 */

type Bucket = { count: number; resetAt: number };

const buckets = new Map<string, Bucket>();
const MAX_KEYS = 5_000;

function prune(now: number): void {
  if (buckets.size < MAX_KEYS) {
    if (buckets.size < 500) return;
    for (const [key, bucket] of buckets) {
      if (now >= bucket.resetAt) buckets.delete(key);
    }
    return;
  }
  for (const [key, bucket] of buckets) {
    if (now >= bucket.resetAt) buckets.delete(key);
  }
  if (buckets.size > MAX_KEYS) {
    let dropped = 0;
    for (const key of buckets.keys()) {
      buckets.delete(key);
      dropped += 1;
      if (dropped >= Math.floor(MAX_KEYS / 2)) break;
    }
  }
}

export function allowAuthAttempt(
  key: string,
  max: number,
  windowMs: number,
): boolean {
  const now = Date.now();
  prune(now);
  const existing = buckets.get(key);
  if (!existing || now >= existing.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (existing.count >= max) return false;
  existing.count += 1;
  return true;
}
