/**
 * Result-list steers (“more sports”, “more coffee things”) that accumulate
 * on top of the original gift request / person profile — never replace it.
 */

export const MAX_MODIFIERS = 8;
export const MAX_MODIFIER_CHARS = 120;

/** Cap and clean modifier strings from the client. */
export function sanitizeModifiers(raw: unknown, limit = MAX_MODIFIERS): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim().replace(/\s+/g, " ").slice(0, MAX_MODIFIER_CHARS);
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
    if (out.length >= limit) break;
  }
  return out;
}

/** Append one steer, de-duping case-insensitively. */
export function appendModifier(
  existing: string[],
  next: string,
  limit = MAX_MODIFIERS,
): string[] {
  const cleaned = next.trim().replace(/\s+/g, " ").slice(0, MAX_MODIFIER_CHARS);
  if (!cleaned) return sanitizeModifiers(existing, limit);
  return sanitizeModifiers([...existing, cleaned], limit);
}

/**
 * Build the effective shopper note for parse / search / invent.
 * Keeps the base brief first; steers are additive direction, not a rewrite.
 */
export function mergeSearchQuery(baseQuery: string, modifiers: string[]): string {
  const base = baseQuery.trim();
  const steers = sanitizeModifiers(modifiers);
  if (!steers.length) return base;
  const steerLine = steers.join("; ");
  const suffix = `Steer toward (keep the person, occasion, budget, and tastes above — do not forget them): ${steerLine}`;
  if (!base) return suffix;
  // Allow room past the typed 800-char base so steers still attach.
  return `${base}. ${suffix}`.slice(0, 1400);
}

/** Explicit prompt block so Grok treats steers as emphasis, not a new brief. */
export function formatModifiersForPrompt(modifiers: string[]): string {
  const steers = sanitizeModifiers(modifiers);
  if (!steers.length) return "";
  return [
    "Shopper steers (emphasize these directions on NEW ideas):",
    JSON.stringify(steers),
    "CRITICAL: Keep honoring the original person profile / gift request (who, occasion, budget, likes, avoidances). Steers refine emphasis; they must not replace or erase that brief.",
  ].join("\n");
}
