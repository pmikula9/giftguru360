/**
 * Force search miss so invent + first-page verify run (Buy backfill path).
 */
import { giftProvider } from "../src/lib/gift-provider";

async function main() {
  process.env.GIFTGURU_FORCE_SEARCH_MISS = "1";
  const t0 = Date.now();
  const result = await giftProvider.search(
    "Christmas gift for my dad under $150 who likes golf and grilling",
    { forceResults: true },
  );
  console.log(
    JSON.stringify(
      {
        ms: Date.now() - t0,
        status: result.status,
        ideas: result.ideas.length,
        withBuy: result.ideas.filter((i) => Boolean(i.url)).length,
        firstPageBuy: result.ideas.slice(0, 8).filter((i) => Boolean(i.url))
          .length,
        sample: result.ideas.slice(0, 6).map((i) => ({
          name: i.name.slice(0, 70),
          url: i.url,
          store: i.storeName,
        })),
        unavailableReason: result.unavailableReason,
      },
      null,
      2,
    ),
  );
  if (result.status !== "results" || result.ideas.length < 4) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
