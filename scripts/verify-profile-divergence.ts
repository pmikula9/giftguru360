/**
 * Smoke-check: AI failure must not silently return the starter catalog,
 * and two different person briefs should produce clearly different idea titles.
 */
import { giftProvider } from "../src/lib/gift-provider";

const GOLF = "Christmas gift for my dad who likes golf under $150";
const WIFE =
  "Christmas gift for my wife under $900 who likes cashmere and European fashion — avoid candles";

function titleSet(result: { ideas?: Array<{ name: string }> }) {
  return (result.ideas || []).map((i) => i.name.toLowerCase());
}

function overlapRatio(a: string[], b: string[]) {
  if (!a.length || !b.length) return 0;
  const setB = new Set(b);
  const hits = a.filter((t) => setB.has(t)).length;
  return hits / Math.min(a.length, b.length);
}

async function main() {
  const savedKey = process.env.GIFTGURU_AI_API_KEY;
  delete process.env.GIFTGURU_AI_API_KEY;

  const unavailable = await giftProvider.search(GOLF, { forceResults: true });
  if (unavailable.status !== "unavailable") {
    throw new Error(
      `Expected unavailable without AI key, got ${unavailable.status} / ${unavailable.provider}`,
    );
  }
  if (unavailable.ideas?.length) {
    throw new Error(
      "Unavailable response must not include starter catalog ideas",
    );
  }
  console.log("OK: missing AI key → status unavailable (no catalog)");

  const optedIn = await giftProvider.search(GOLF, {
    forceResults: true,
    allowSampleFallback: true,
  });
  if (optedIn.status !== "results" || optedIn.provider !== "sample") {
    throw new Error(
      `Expected opt-in sample results, got ${optedIn.status}/${optedIn.provider}`,
    );
  }
  console.log(`OK: opt-in sample → ${optedIn.ideas.length} starter ideas`);

  if (!savedKey) {
    console.log("SKIP: no GIFTGURU_AI_API_KEY — cannot check live divergence");
    return;
  }
  process.env.GIFTGURU_AI_API_KEY = savedKey;

  console.log("Calling Grok for golf dad…");
  let started = Date.now();
  const golf = await giftProvider.search(GOLF, { forceResults: true });
  console.log(`golf done in ${Math.round((Date.now() - started) / 1000)}s`);

  console.log("Calling Grok for cashmere wife…");
  started = Date.now();
  const wife = await giftProvider.search(WIFE, { forceResults: true });
  console.log(`wife done in ${Math.round((Date.now() - started) / 1000)}s`);

  for (const [label, result] of [
    ["golf", golf],
    ["wife", wife],
  ] as const) {
    console.log(
      `${label}: status=${result.status} provider=${result.provider} ideas=${result.ideas?.length || 0}`,
    );
    console.log(
      `  top: ${(result.ideas || [])
        .slice(0, 6)
        .map((i) => i.name)
        .join(" | ")}`,
    );
  }

  if (golf.status !== "results" || wife.status !== "results") {
    throw new Error(
      "Both AI searches must return results for divergence check",
    );
  }
  if (golf.provider !== "ai" || wife.provider !== "ai") {
    throw new Error("Both searches must use AI provider (not sample)");
  }

  const golfTitles = titleSet(golf);
  const wifeTitles = titleSet(wife);
  const ratio = overlapRatio(golfTitles, wifeTitles);
  console.log(`Title overlap ratio: ${(ratio * 100).toFixed(1)}%`);
  if (ratio > 0.25) {
    throw new Error(
      `Ideas look too similar across profiles (overlap ${(ratio * 100).toFixed(1)}%)`,
    );
  }

  const golfBlob = golfTitles.join(" ");
  const wifeBlob = wifeTitles.join(" ");
  const golfLooksGolf =
    /golf|putt|tee|driver|fairway|titleist|footjoy|callaway|ping|rangefinder|wedge/.test(
      golfBlob,
    );
  const wifeLooksFashion =
    /cashmere|scarf|coat|wool|fashion|silk|bag|sweater|wrap|knit|loafers|blouse/.test(
      wifeBlob,
    );
  if (!golfLooksGolf) {
    console.warn("WARN: golf dad titles may not clearly mention golf gear");
  }
  if (!wifeLooksFashion) {
    console.warn(
      "WARN: wife titles may not clearly mention cashmere/fashion",
    );
  }
  console.log("OK: AI results clearly diverge across profiles");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
