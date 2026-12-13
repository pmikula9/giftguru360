/**
 * Smoke: Find similar should attach real PDP Buy links when available.
 */
import { giftProvider } from "../src/lib/gift-provider";

async function main() {
  // Use Dinnerware (common invent/UI label) — must still keep China/Porcelain
  // search PDPs and attach Buy (genre aisle normalization regression guard).
  const seed = {
    id: "seed-rc",
    name: "Royal Copenhagen Blue Fluted Mega Square Dish",
    category: "Dinnerware",
    priceApprox: 120,
    whyItFits: "Classic Danish porcelain serving dish in Blue Fluted Mega.",
  };

  const t0 = Date.now();
  const result = await giftProvider.search(
    "Christmas gift for my wife under $200 who likes china and European porcelain",
    { similarTo: seed, forceResults: true },
  );
  const ms = Date.now() - t0;
  const withBuy = result.ideas.filter((i) => Boolean(i.url));
  console.log(
    JSON.stringify(
      {
        ms,
        status: result.status,
        similarTo: result.similarTo,
        ideas: result.ideas.length,
        withBuy: withBuy.length,
        note: result.note?.slice(0, 160),
        sample: result.ideas.slice(0, 6).map((i) => ({
          name: i.name.slice(0, 60),
          category: i.category,
          hasBuy: Boolean(i.url),
          store: i.storeName,
          url: i.url?.slice(0, 80) || null,
        })),
      },
      null,
      2,
    ),
  );

  if (result.status !== "results" || result.ideas.length < 2) {
    process.exitCode = 1;
    return;
  }
  // Prefer some Buy links; allow soft miss but warn.
  if (!withBuy.length) {
    console.warn("WARN: Find similar returned zero Buy links");
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
