/** How many gift ideas to show on each results page. */
export const PAGE_SIZE = 10;

/**
 * How many ideas a search should aim to return in one response
 * (enough for several PAGE_SIZE pages of browsing).
 */
export const RESULT_POOL_SIZE = 30;

/**
 * How many extra ideas to generate when the shopper hits Next / Load more
 * at the end of the current pool. Bounded on purpose (cost / latency) —
 * not an unbounded flood in one click.
 */
export const EXPAND_BATCH_SIZE = 20;

/** Cap exclude / feedback title lists sent with an expand request. */
export const MAX_EXCLUDE_TITLES = 80;
