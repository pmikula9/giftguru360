/**
 * Offline checks: pipeline soft deadline + verify pass planning.
 */
import {
  msUntilPipelineDeadline,
  PIPELINE_SOFT_DEADLINE_MS,
  SIMILAR_PIPELINE_SOFT_DEADLINE_MS,
} from "../src/lib/gift-provider";
import {
  GIFTS_ROUTE_MAX_DURATION_MS,
  GIFTS_ROUTE_MAX_DURATION_SEC,
  SEARCH_CLIENT_TIMEOUT_MS,
} from "../src/lib/search-duration";
import { planVerifyPasses } from "../src/lib/verify-products";

function assert(cond: unknown, message: string): asserts cond {
  if (!cond) throw new Error(message);
}

function main() {
  assert(
    GIFTS_ROUTE_MAX_DURATION_SEC === 800,
    "route maxDuration should request 800s host ceiling",
  );
  assert(
    PIPELINE_SOFT_DEADLINE_MS === GIFTS_ROUTE_MAX_DURATION_MS - 20_000,
    "soft wall leaves 20s response headroom",
  );
  assert(
    SEARCH_CLIENT_TIMEOUT_MS === GIFTS_ROUTE_MAX_DURATION_MS - 10_000,
    "client abort stays under maxDuration",
  );
  assert(
    SEARCH_CLIENT_TIMEOUT_MS > PIPELINE_SOFT_DEADLINE_MS,
    "client waits longer than soft wall",
  );

  const started = 1_000_000;
  assert(
    msUntilPipelineDeadline(started, started) === PIPELINE_SOFT_DEADLINE_MS,
    "full budget at t0",
  );
  assert(
    msUntilPipelineDeadline(started, started + 140_000) ===
      PIPELINE_SOFT_DEADLINE_MS - 140_000,
    "remaining after 140s",
  );
  assert(
    msUntilPipelineDeadline(started, started + 900_000) === 0,
    "clamped at 0 past deadline",
  );
  assert(
    SIMILAR_PIPELINE_SOFT_DEADLINE_MS === PIPELINE_SOFT_DEADLINE_MS,
    "Find similar soft wall matches primary (do not cut short)",
  );
  assert(
    !planVerifyPasses(
      msUntilPipelineDeadline(
        started,
        started + 140_000,
        SIMILAR_PIPELINE_SOFT_DEADLINE_MS,
      ),
    ).skip,
    "similar mid-pipeline still runs Buy verify",
  );
  assert(
    planVerifyPasses(
      msUntilPipelineDeadline(
        started,
        started + SIMILAR_PIPELINE_SOFT_DEADLINE_MS - 5_000,
        SIMILAR_PIPELINE_SOFT_DEADLINE_MS,
      ),
    ).skip,
    "similar skips Buy verify only near hard cut-off",
  );

  const skip = planVerifyPasses(8_000);
  assert(skip.skip, "near cut-off skips verify");

  const mid = planVerifyPasses(40_000);
  assert(!mid.skip, "40s should still run Buy verify");
  assert(mid.firstPassMs > 0, "first pass budget");
  assert(mid.openRetryMs > 0, "keep open retry when splitting 40s");

  const rich = planVerifyPasses(80_000);
  assert(!rich.skip && rich.openRetryMs > 0, "80s allows open retry");

  const unlimited = planVerifyPasses(undefined);
  assert(!unlimited.skip && unlimited.openRetryMs > 0, "default allows both");

  console.log(
    JSON.stringify(
      {
        ok: true,
        maxDurationSec: GIFTS_ROUTE_MAX_DURATION_SEC,
        softDeadlineMs: PIPELINE_SOFT_DEADLINE_MS,
        clientTimeoutMs: SEARCH_CLIENT_TIMEOUT_MS,
      },
      null,
      2,
    ),
  );
}

main();
