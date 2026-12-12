/**
 * Reproduce / measure Buy attachment for a concrete china brand idea,
 * including when it sits behind vague invent fill-ins (live miss mode).
 */
import { mapIdeasWithReliableBuyLinks } from "../src/lib/enrich-buy-links";
import {
  isConcreteBrandProductIdea,
  pickVerifyLookupIdeas,
  verifyFirstPageProducts,
} from "../src/lib/verify-products";
import type { GiftResultIdea } from "../src/lib/types";

const TARGET =
  "Royal Copenhagen Blue Fluted Plain Porcelain Dinner Plate";

async function runCase(
  label: string,
  raw: Array<{
    id: string;
    name: string;
    whyItFits: string;
    priceApprox: number;
    category: string;
    matchScore: number;
  }>,
) {
  const seeded: GiftResultIdea[] = mapIdeasWithReliableBuyLinks(raw, 16);
  const pick = pickVerifyLookupIdeas(seeded, 8).map((i) => i.id);
  console.log(`\n=== ${label} ===`);
  console.log("concrete?", isConcreteBrandProductIdea(TARGET));
  console.log("verify pick order", pick);

  const t0 = Date.now();
  const after = await verifyFirstPageProducts(seeded);
  const target =
    after.find((i) => /royal copenhagen/i.test(i.name)) ||
    after.find((i) => i.id === "rc-plate");
  const summary = {
    ms: Date.now() - t0,
    targetName: target?.name,
    hasBuy: Boolean(target?.url),
    url: target?.url,
    store: target?.storeName,
    withBuy: after.filter((i) => Boolean(i.url)).length,
  };
  console.log(JSON.stringify(summary, null, 2));
  return summary;
}

async function main() {
  const targetIdea = {
    id: "rc-plate",
    name: TARGET,
    whyItFits:
      "Classic Danish porcelain dinner plate in the Blue Fluted Plain pattern — look for the 27 cm size with the fluted rim and underglaze blue motif.",
    priceApprox: 95,
    category: "China",
    matchScore: 90,
  };

  const fillers = Array.from({ length: 8 }, (_, i) => ({
    id: `filler-${i}`,
    name: `Soft cozy throw accent ${i + 1}`,
    whyItFits: "Ambient home filler without a specific brand SKU.",
    priceApprox: 40 + i,
    category: "Home",
    matchScore: 50 - i,
  }));

  // Live-miss shape: vague invent titles first, concrete china title late.
  const buried = await runCase("buried-behind-vague", [
    ...fillers,
    targetIdea,
  ]);

  const leading = await runCase("leading-concrete", [
    targetIdea,
    ...fillers.slice(0, 2),
  ]);

  if (!buried.hasBuy && !leading.hasBuy) {
    console.error("Royal Copenhagen Buy URL missing in both cases");
    process.exitCode = 1;
  } else if (!buried.hasBuy) {
    console.error("Still missing when buried behind vague invent titles");
    process.exitCode = 1;
  } else {
    console.log("\nOK: concrete china idea received a Buy URL when buried");
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
