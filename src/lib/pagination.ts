/**
 * How many gift ideas to show on each results page.
 * Hybrid invent→verify pilot: slightly fewer first-page cards so more of
 * them can carry verified Buy links (load more / expand still fills the rest).
 */
export const PAGE_SIZE = 8;

/**
 * How many ideas a search should aim to return in one response
 * (enough for a couple PAGE_SIZE pages; Load more / expand fills the rest).
 * Kept modest so invent finishes reliably instead of timing out into failure.
 */
export const RESULT_POOL_SIZE = 16;

/**
 * How many extra ideas to generate when the shopper hits Next / Load more
 * at the end of the current pool. Bounded on purpose (cost / latency) —
 * not an unbounded flood in one click.
 */
export const EXPAND_BATCH_SIZE = 20;

/** Cap exclude / feedback title lists sent with an expand request. */
export const MAX_EXCLUDE_TITLES = 80;
