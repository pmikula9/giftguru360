/**
 * Shared gift-search duration budget for /api/gifts (primary + Find similar).
 *
 * Prefer finishing invent + Buy verify over cutting short. Hosting platforms
 * read `maxDuration` from the route; client abort stays just under that wall.
 *
 * Ceiling chosen: **800s** — the highest generally available Next/Vercel-style
 * function maxDuration (Pro GA). Hobby-class hosts may clamp lower; we still
 * request 800 so capable hosts keep working.
 */

/**
 * Route segment maxDuration (seconds) for POST /api/gifts.
 * Must match the numeric literal `export const maxDuration = 800` in
 * `src/app/api/gifts/route.ts` (Next requires a static number there).
 */
export const GIFTS_ROUTE_MAX_DURATION_SEC = 800;

export const GIFTS_ROUTE_MAX_DURATION_MS = GIFTS_ROUTE_MAX_DURATION_SEC * 1000;

/**
 * Soft wall-clock for search→invent→verify.
 * Leave headroom under maxDuration to serialize the JSON response.
 */
export const PIPELINE_SOFT_DEADLINE_MS = GIFTS_ROUTE_MAX_DURATION_MS - 20_000;

/** Find similar shares the primary soft wall — do not cut short. */
export const SIMILAR_PIPELINE_SOFT_DEADLINE_MS = PIPELINE_SOFT_DEADLINE_MS;

/**
 * Browser AbortController for invent/search/Find similar fetches.
 * Stay under maxDuration so the client does not abort a still-valid server run.
 */
export const SEARCH_CLIENT_TIMEOUT_MS = GIFTS_ROUTE_MAX_DURATION_MS - 10_000;
