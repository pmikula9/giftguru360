import { MAX_EXCLUDE_TITLES } from "./pagination";
import { normalizeGiftTitle } from "./similar";

/** Cap and clean title lists from the client for expand / feedback. */
export function sanitizeTitleList(raw: unknown, limit = MAX_EXCLUDE_TITLES): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim().slice(0, 200);
    if (!trimmed) continue;
    const key = normalizeGiftTitle(trimmed);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
    if (out.length >= limit) break;
  }
  return out;
}

export function sanitizeExcludeIdeas(
  raw: unknown,
  limit = MAX_EXCLUDE_TITLES,
): Array<{ id?: string; name: string; url?: string | null }> {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: Array<{ id?: string; name: string; url?: string | null }> = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const body = item as Record<string, unknown>;
    if (typeof body.name !== "string") continue;
    const name = body.name.trim().slice(0, 200);
    if (!name) continue;
    const key = normalizeGiftTitle(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: typeof body.id === "string" ? body.id.slice(0, 120) : undefined,
      name,
      url: typeof body.url === "string" ? body.url.slice(0, 500) : null,
    });
    if (out.length >= limit) break;
  }
  return out;
}

/** True when a candidate title matches any disliked title (normalized). */
export function titleMatchesAny(name: string, titles: string[]): boolean {
  const key = normalizeGiftTitle(name);
  if (!key) return false;
  return titles.some((title) => {
    const other = normalizeGiftTitle(title);
    return Boolean(other) && (other === key || key.includes(other) || other.includes(key));
  });
}
