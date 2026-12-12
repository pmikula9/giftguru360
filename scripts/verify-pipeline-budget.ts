/**
 * Offline checks: pipeline soft deadline + verify pass planning.
 */
import {
  msUntilPipelineDeadline,
  PIPELINE_SOFT_DEADLINE_MS,
} from "../src/lib/gift-provider";
import { planVerifyPasses } from "../src/lib/verify-products";

function assert(cond: unknown, message: string): asserts cond {
  if (!cond) throw new Error(message);
}

function main() {
  const started = 1_000_000;
  assert(
    msUntilPipelineDeadline(started, started) === PIPELINE_SOFT_DEADLINE_MS,
    "full budget at t0",
  );
  assert(
    msUntilPipelineDeadline(started, started + 140_000) === 10_000,
    "10s left after 140s",
  );
  assert(
    msUntilPipelineDeadline(started, started + 200_000) === 0,
    "clamped at 0 past deadline",
  );

  const skip = planVerifyPasses(8_000);
  assert(skip.skip, "low budget skips verify");

  const mid = planVerifyPasses(40_000);
  assert(!mid.skip, "40s should run verify");
  assert(mid.firstPassMs > 0, "first pass budget");
  assert(mid.openRetryMs === 0, "40s should not open-retry");

  const rich = planVerifyPasses(80_000);
  assert(!rich.skip && rich.openRetryMs > 0, "80s allows open retry");

  const unlimited = planVerifyPasses(undefined);
  assert(!unlimited.skip && unlimited.openRetryMs > 0, "default allows both");

  console.log("OK: pipeline budget + verify pass planning");
}

main();
