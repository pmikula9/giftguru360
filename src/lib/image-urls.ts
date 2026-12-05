/** Sanitize product image URLs — https only, real hostnames. */

const BLOCKED_SCHEMES = /^(javascript|data|vbscript|file|about):/i;

/**
 * Accept only well-formed https image URLs with a real hostname.
 * Rejects http, javascript:/data:, credentials, and malformed strings.
 */
export function sanitizeImageUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || BLOCKED_SCHEMES.test(trimmed)) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return null;
    if (!parsed.hostname || !parsed.hostname.includes(".")) return null;
    parsed.username = "";
    parsed.password = "";
    return parsed.toString();
  } catch {
    return null;
  }
}
