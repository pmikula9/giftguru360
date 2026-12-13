/**
 * Offline gates: Find similar must keep same-aisle search PDPs when invent
 * and search use different category labels (e.g. Dinnerware vs China).
 */
import {
  filterToSameGenre,
  normalizeGenreCategory,
  resolveGenreSignature,
} from "../src/lib/similar";
import type { GiftResultIdea, SimilarGiftSeed } from "../src/lib/types";

function assert(cond: unknown, message: string): asserts cond {
  if (!cond) throw new Error(message);
}

function main() {
  assert(
    normalizeGenreCategory("China") === "home",
    "China category should map to home aisle",
  );
  assert(
    normalizeGenreCategory("Dinnerware") === "home",
    "Dinnerware category should map to home aisle",
  );
  assert(
    normalizeGenreCategory("Porcelain") === "home",
    "Porcelain category should map to home aisle",
  );
  assert(
    normalizeGenreCategory("Tableware") === "home",
    "Tableware category should map to home aisle",
  );
  assert(
    normalizeGenreCategory("Fine Bone China") === "home",
    "Fine Bone China should map to home aisle",
  );

  const seed: SimilarGiftSeed = {
    id: "seed-mega",
    name: "Royal Copenhagen Blue Fluted Mega Square Dish",
    category: "Dinnerware",
    priceApprox: 120,
    whyItFits: "Blue fluted porcelain serving dish",
  };

  const seedGenre = resolveGenreSignature(seed);
  assert(seedGenre.category === "home", `seed aisle got ${seedGenre.category}`);
  assert(
    seedGenre.productType === "china",
    `seed product type got ${seedGenre.productType}`,
  );

  const ideas: GiftResultIdea[] = [
    {
      id: "web-1",
      name: "Wedgwood Nature Dinner Plate",
      whyItFits: "Classic English porcelain dinner plate",
      priceApprox: 90,
      category: "China",
      matchScore: 92,
      url: "https://www.amazon.com/Wedgwood-Nature-Dinner-Plate/dp/B00TEST001",
      storeName: "Amazon",
      imageUrl: null,
    },
    {
      id: "web-2",
      name: "Spode Blue Italian Earthenware Dinner Plate",
      whyItFits: "Blue-pattern earthenware plate",
      priceApprox: 45,
      category: "Porcelain",
      matchScore: 90,
      url: "https://www.amazon.com/Spode-Italian-Dinner-Plate/dp/B00TEST002",
      storeName: "Amazon",
      imageUrl: null,
    },
    {
      id: "ai-0",
      name: "Wedgwood Wild Strawberry bone china rectangular tray",
      whyItFits: "Serving tray alternative in the same dinnerware lane",
      priceApprox: 145,
      category: "Dinnerware",
      matchScore: 88,
      url: null,
      storeName: null,
      imageUrl: null,
    },
    {
      id: "off-lane",
      name: "Apple AirPods Pro",
      whyItFits: "Wireless earbuds",
      priceApprox: 249,
      category: "Tech",
      matchScore: 40,
      url: "https://www.amazon.com/dp/B0TESTTECH",
      storeName: "Amazon",
      imageUrl: null,
    },
  ];

  const kept = filterToSameGenre(ideas, seed);
  assert(
    kept.some((idea) => idea.id === "web-1"),
    "China-labeled search PDP must survive Dinnerware seed genre filter",
  );
  assert(
    kept.some((idea) => idea.id === "web-2"),
    "Porcelain-labeled search PDP must survive Dinnerware seed genre filter",
  );
  assert(
    kept.some((idea) => idea.id === "ai-0"),
    "Same-lane invent idea without Buy must still show",
  );
  assert(
    !kept.some((idea) => idea.id === "off-lane"),
    "Tech must not pass china/dinnerware genre filter",
  );
  assert(
    kept.filter((idea) => Boolean(idea.url)).length >= 2,
    "Find similar must retain shoppable search PDPs across category label variants",
  );

  console.log("verify-find-similar-genre-gates: ok");
}

main();
