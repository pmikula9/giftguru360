/**
 * Per-viewer / per-IP throttle for paid gift search (Grok).
 * In-memory only — enough to blunt abuse on a single instance.
 *
 * Public apps have no Cursor gate, so limits must be tight enough that a
 * shared URL cannot burn unbounded API spend.
 */

const WINDOW_MS = 5 * 60_000;
/** Anonymous (IP) searches per window — each call can run minutes of Grok. */
const MAX_ANON_PER_WINDOW = 6;
/** Signed-in searches per window. */
const MAX_SIGNED_PER_WINDOW = 12;
/** Concurrent in-flight searches per key (stops tab-storm before window fills). */
const MAX_IN_FLIGHT = 2;

type Bucket = { count: number; resetAt: number };

const buckets = new Map<string, Bucket>();
const inFlight = new Map<string, number>();

export type GiftSearchAudience = "anon" | "signed";

function maxFor(audience: GiftSearchAudience): number {
  return audience === "signed" ? MAX_SIGNED_PER_WINDOW : MAX_ANON_PER_WINDOW;
}

function withinWindow(key: string, audience: GiftSearchAudience): boolean {
  const now = Date.now();
  const existing = buckets.get(key);
  const max = maxFor(audience);

  if (!existing || now >= existing.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return true;
  }

  if (existing.count >= max) return false;
  existing.count += 1;
  return true;
}

/**
 * Reserve a gift-search slot. Call {@link releaseGiftSearch} when the
 * request finishes (success or failure), including streamed responses.
 */
export function beginGiftSearch(
  viewerKey: string,
  audience: GiftSearchAudience = "anon",
): boolean {
  const key = viewerKey.trim() || "anonymous";
  const flying = inFlight.get(key) ?? 0;
  if (flying >= MAX_IN_FLIGHT) return false;
  if (!withinWindow(key, audience)) return false;
  inFlight.set(key, flying + 1);
  return true;
}

export function releaseGiftSearch(viewerKey: string): void {
  const key = viewerKey.trim() || "anonymous";
  const flying = inFlight.get(key) ?? 0;
  if (flying <= 1) {
    inFlight.delete(key);
    return;
  }
  inFlight.set(key, flying - 1);
}
