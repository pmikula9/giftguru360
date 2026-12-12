/**
 * Smoke-check: search-first PDP / source∩URL keep gates (no live API).
 */
import { isSearchStyleUrl } from "../src/lib/buy-links";
import {
  isProductPage,
  urlInSearchSources,
  urlKey,
} from "../src/lib/product-pages";
import {
  collectSearchSourceKeys,
  keepSearchShopGifts,
} from "../src/lib/search-products";
import { isProductPage } from "../src/lib/product-pages";
import {
  isConcreteBrandProductIdea,
  isStrictProductTitleMatch,
  pickVerifyLookupIdeas,
} from "../src/lib/verify-products";
import type { GiftResultIdea } from "../src/lib/types";

function assert(cond: unknown, message: string): asserts cond {
  if (!cond) throw new Error(message);
}

function main() {
  assert(
    isProductPage("https://www.amazon.com/dp/B08LMHVVMT"),
    "Amazon /dp/ should be PDP",
  );
  assert(
    isProductPage("https://www.amazon.com/gp/product/B08LMHVVMT"),
    "Amazon /gp/product/ should be PDP",
  );
  assert(
    isProductPage("https://www.walmart.com/ip/Some-Product/123456"),
    "Walmart /ip/ should be PDP",
  );
  assert(
    isProductPage("https://www.target.com/p/some-product/-/A-12345678"),
    "Target /p/ should be PDP",
  );
  assert(
    isProductPage(
      "https://www.nordstrom.com/s/pure-cashmere-feather-light-maxi-wrap-stole/8889640",
    ),
    "Nordstrom /s/slug/id should be PDP",
  );
  assert(
    !isProductPage("https://www.amazon.com/s?k=cashmere+wrap"),
    "Amazon search must not be PDP",
  );
  assert(
    isSearchStyleUrl("https://www.amazon.com/s?k=cashmere+wrap"),
    "Amazon search flagged",
  );
  assert(
    !isProductPage("https://www.amazon.com/gp/best-of/gift-guide"),
    "Gift guide must not be PDP",
  );

  const amazonKey = urlKey("https://www.amazon.com/Foo-Bar/dp/B08LMHVVMT?psc=1");
  assert(amazonKey === "amazon.com/dp/B08LMHVVMT", `urlKey amazon got ${amazonKey}`);

  const sources = new Set([amazonKey!]);
  assert(
    urlInSearchSources("https://www.amazon.com/dp/B08LMHVVMT", sources),
    "source match should hit",
  );
  assert(
    !urlInSearchSources("https://www.amazon.com/dp/B000000000", sources),
    "different ASIN must not match",
  );

  const kept = keepSearchShopGifts(
    [
      {
        name: "Limoges Porcelain Tea Set",
        whyItFits: "Matches a love of china",
        url: "https://www.amazon.com/dp/B08LMHVVMT",
        storeName: "Amazon",
        priceApprox: 120,
      },
      {
        name: "Fake invented",
        whyItFits: "no source",
        url: "https://www.amazon.com/dp/B000000000",
      },
      {
        name: "Search page",
        url: "https://www.amazon.com/s?k=tea+set",
      },
    ],
    sources,
    { poolSize: 8 },
  );
  assert(kept.length === 1, `expected 1 kept gift, got ${kept.length}`);
  assert(kept[0].url?.includes("B08LMHVVMT"), "kept URL should be the source PDP");

  const collected = collectSearchSourceKeys({
    output: [
      {
        type: "web_search_call",
        action: {
          sources: [
            { url: "https://www.amazon.com/dp/B08LMHVVMT?tag=x" },
            { url: "https://www.walmart.com/ip/Tea/999" },
          ],
        },
      },
    ],
  });
  assert(collected.has("amazon.com/dp/B08LMHVVMT"), "collect amazon source");
  assert(collected.has("walmart.com/ip/999"), "collect walmart source");

  // Soft-keep when tool sources are missing: clear PDPs only, never search URLs.
  const softKept = keepSearchShopGifts(
    [
      {
        name: "Soft PDP",
        url: "https://www.amazon.com/dp/B08LMHVVMT",
        storeName: "Amazon",
      },
      {
        name: "Search dump",
        url: "https://www.amazon.com/s?k=soft+pdp",
      },
    ],
    new Set(),
    { poolSize: 8, requireSourceMatch: false },
  );
  assert(softKept.length === 1, `soft-keep expected 1, got ${softKept.length}`);
  assert(
    softKept[0].url?.includes("B08LMHVVMT"),
    "soft-keep should retain the PDP",
  );

  const china =
    "Royal Copenhagen Blue Fluted Plain Porcelain Dinner Plate";
  assert(isConcreteBrandProductIdea(china), "china title should be concrete");
  assert(
    isStrictProductTitleMatch(
      china,
      "Royal Copenhagen Blue Fluted Plain Dinner Plate",
    ),
    "plain plate should match",
  );
  assert(
    !isStrictProductTitleMatch(
      china,
      "Royal Copenhagen Blue Fluted Mega Dinner Plate",
    ),
    "mega sibling must not match plain",
  );
  assert(
    isProductPage(
      "https://www.royalcopenhagen.com/us/blue-fluted-plain/dinner-plate",
    ),
    "brand path should count as PDP",
  );

  const pool = [
    {
      id: "vague",
      name: "soft cozy throw",
      url: null,
      whyItFits: "",
      priceApprox: 1,
      category: "Home",
      matchScore: 1,
      storeName: null,
      imageUrl: null,
    },
    {
      id: "rc",
      name: china,
      url: null,
      whyItFits: "",
      priceApprox: 1,
      category: "China",
      matchScore: 1,
      storeName: null,
      imageUrl: null,
    },
  ] as GiftResultIdea[];
  const picked = pickVerifyLookupIdeas(pool, 1);
  assert(picked[0]?.id === "rc", "concrete china should be verify-first");

  console.log("OK: search-first PDP / source keep gates");
}

main();
