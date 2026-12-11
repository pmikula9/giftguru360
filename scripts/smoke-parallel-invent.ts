/**
 * Smoke: rich query must return ideas even when web_search keeps 0 PDPs
 * (the live unavailable path after serial invent-after-search).
 *
 * Run with GIFTGURU_FORCE_SEARCH_MISS=1 to simulate search miss.
 */
import { giftProvider } from "../src/lib/gift-provider";

const RICH =
  "Christmas gift for my dad under $150 who likes golf and grilling";
const THIN = "gift for my mom";

async function run(label: string, query: string, forceResults = false) {
  const t0 = Date.now();
  const rich = await giftProvider.search(query, { forceResults });
  console.log(
    JSON.stringify({
      label,
      forceSearchMiss: process.env.GIFTGURU_FORCE_SEARCH_MISS === "1",
      ms: Date.now() - t0,
      status: rich.status,
      ideas: rich.ideas?.length ?? 0,
      clarifying: rich.clarifyingQuestions?.length ?? 0,
      unavailableReason: rich.unavailableReason,
      note: rich.note?.slice(0, 180),
      sample: (rich.ideas || []).slice(0, 3).map((i) => ({
        name: i.name,
        url: Boolean(i.url),
      })),
    }),
  );
  return rich;
}

async function main() {
  console.log("key set?", Boolean(process.env.GIFTGURU_AI_API_KEY));
  await run("thin-mom", THIN);

  process.env.GIFTGURU_FORCE_SEARCH_MISS = "1";
  const miss = await run("rich-golf-dad-search-miss", RICH);
  if (miss.status !== "results" || !(miss.ideas?.length > 0)) {
    console.error("FAIL: expected results with ideas on search miss");
    process.exit(1);
  }

  delete process.env.GIFTGURU_FORCE_SEARCH_MISS;
  const ok = await run("rich-golf-dad-normal", RICH);
  if (ok.status !== "results" || !(ok.ideas?.length > 0)) {
    console.error("FAIL: expected results with ideas on normal rich search");
    process.exit(1);
  }
  console.log("PASS");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
