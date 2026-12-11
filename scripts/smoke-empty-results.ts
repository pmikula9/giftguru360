import { giftProvider } from "../src/lib/gift-provider";
import { parseGiftQuery } from "../src/lib/parse-query";
import { buildPersonalizationBrief } from "../src/lib/personalize";
import { searchShopProducts } from "../src/lib/search-products";

const RICH =
  "Christmas gift for my dad under $150 who likes golf and grilling";
const THIN = "gift for my mom";
const CHINA =
  "Christmas gift for my wife under $900 who likes cashmere, china, European fashion";

async function run(label: string, fn: () => Promise<unknown>) {
  const t0 = Date.now();
  try {
    const result = await fn();
    const ms = Date.now() - t0;
    if (Array.isArray(result)) {
      const ideas = result as Array<{ id: string; name: string; url?: string | null }>;
      console.log(
        JSON.stringify(
          {
            label,
            ms,
            type: "array",
            count: ideas.length,
            sample: ideas.slice(0, 3).map((i) => ({
              id: i.id,
              name: i.name,
              url: Boolean(i.url),
            })),
          },
          null,
          2,
        ),
      );
      return;
    }
    const r = result as {
      status?: string;
      provider?: string;
      ideas?: Array<{ id: string; name: string; url?: string | null }>;
      clarifyingQuestions?: string[];
      unavailableReason?: string;
      note?: string;
    };
    console.log(
      JSON.stringify(
        {
          label,
          ms,
          status: r.status,
          provider: r.provider,
          ideas: r.ideas?.length ?? 0,
          clarifying: r.clarifyingQuestions?.length ?? 0,
          unavailableReason: r.unavailableReason,
          note: r.note?.slice(0, 180),
          sample: (r.ideas || []).slice(0, 3).map((i) => ({
            id: i.id,
            name: i.name,
            url: Boolean(i.url),
          })),
          questions: r.clarifyingQuestions,
        },
        null,
        2,
      ),
    );
  } catch (e) {
    console.log(
      JSON.stringify(
        {
          label,
          ms: Date.now() - t0,
          error: String(e instanceof Error ? e.stack || e.message : e),
        },
        null,
        2,
      ),
    );
  }
}

async function main() {
  console.log("key set?", Boolean(process.env.GIFTGURU_AI_API_KEY));
  await run("thin-mom", () => giftProvider.search(THIN));
  await run("rich-golf-dad", () => giftProvider.search(RICH));
  await run("china-clarify", () => giftProvider.search(CHINA));
  await run("china-force", () =>
    giftProvider.search(CHINA, { forceResults: true }),
  );
  const parsed = parseGiftQuery(RICH);
  const brief = buildPersonalizationBrief(parsed);
  await run("searchShopProducts-only", () =>
    searchShopProducts({ query: RICH, parsed, brief, targetCount: 10 }),
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
