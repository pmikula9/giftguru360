import { giftProvider } from "../src/lib/gift-provider";

const RICH =
  "Christmas gift for my dad under $150 who likes golf and grilling";

async function main() {
  console.log("key set?", Boolean(process.env.GIFTGURU_AI_API_KEY));
  const t0 = Date.now();
  const result = await giftProvider.search(RICH);
  const ms = Date.now() - t0;
  console.log(
    JSON.stringify(
      {
        ms,
        status: result.status,
        ideas: result.ideas.length,
        withBuy: result.ideas.filter((i) => Boolean(i.url)).length,
        unavailableReason: result.unavailableReason,
        note: result.note?.slice(0, 160),
        sample: result.ideas.slice(0, 4).map((i) => ({
          name: i.name,
          url: Boolean(i.url),
        })),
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
