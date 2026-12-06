import { resolveBuyLink, type BuyLink } from "./buy-links";
import { GIFT_CATALOG } from "./catalog";
import { sanitizeImageUrl } from "./image-urls";
import { tokenizeSimilarity } from "./similar";
import type { GiftIdea, GiftResultIdea } from "./types";

/** Catalog entries that already have a verified product-detail buy URL. */
export function catalogProductsWithBuyLinks(): GiftIdea[] {
  return GIFT_CATALOG.filter((gift) => Boolean(resolveBuyLink(gift)));
}

/** Compact allowlist for the AI prompt — ids map 1:1 to verified PDPs. */
export function catalogAllowlistForPrompt(): Array<{
  id: string;
  name: string;
  category: string;
  priceApprox: number;
  tags: string[];
  storeName: string;
}> {
  return catalogProductsWithBuyLinks().map((gift) => ({
    id: gift.id,
    name: gift.name,
    category: gift.category,
    priceApprox: gift.priceApprox,
    tags: gift.tags.slice(0, 6),
    storeName: gift.storeName || "Shop",
  }));
}

function catalogById(id: string | undefined): GiftIdea | null {
  if (!id || typeof id !== "string") return null;
  const key = id.trim().toLowerCase();
  if (!key) return null;
  return (
    GIFT_CATALOG.find((gift) => gift.id.toLowerCase() === key) ||
    null
  );
}

function scoreCatalogMatch(
  gift: GiftIdea,
  idea: { name: string; category?: string; priceApprox?: number },
): number {
  if (!resolveBuyLink(gift)) return -1;

  let score = 0;
  const ideaTokens = new Set(tokenizeSimilarity(idea.name));
  const giftTokens = new Set([
    ...tokenizeSimilarity(gift.name),
    ...gift.tags,
    ...tokenizeSimilarity(gift.category),
  ]);

  let overlap = 0;
  for (const token of ideaTokens) {
    if (giftTokens.has(token)) {
      overlap += 1;
      score += 10;
    } else if ([...giftTokens].some((t) => t.includes(token) || token.includes(t))) {
      overlap += 1;
      score += 5;
    }
  }

  if (overlap === 0) return -1;

  if (
    idea.category &&
    gift.category.toLowerCase() === idea.category.trim().toLowerCase()
  ) {
    score += 12;
  }

  if (
    typeof idea.priceApprox === "number" &&
    Number.isFinite(idea.priceApprox) &&
    idea.priceApprox > 0
  ) {
    const distance =
      Math.abs(gift.priceApprox - idea.priceApprox) / Math.max(idea.priceApprox, 1);
    if (distance <= 0.25) score += 8;
    else if (distance <= 0.5) score += 4;
    else if (distance > 1.2) score -= 10;
  }

  return score;
}

/**
 * Pick the best unused catalog product with a verified PDP for this AI idea.
 * Requires a minimum similarity so we don't attach unrelated product pages.
 */
export function matchCatalogProduct(
  idea: { name: string; category?: string; priceApprox?: number },
  usedIds: Set<string>,
): GiftIdea | null {
  let best: GiftIdea | null = null;
  let bestScore = 0;

  for (const gift of GIFT_CATALOG) {
    if (usedIds.has(gift.id)) continue;
    const score = scoreCatalogMatch(gift, idea);
    if (score > bestScore) {
      bestScore = score;
      best = gift;
    }
  }

  // Need a real overlap signal — avoid random PDP attachment.
  if (!best || bestScore < 14) return null;
  return best;
}

export type AiIdeaInput = {
  id?: string;
  catalogId?: string;
  name?: string;
  whyItFits?: string;
  priceApprox?: number;
  category?: string;
  matchScore?: number;
  url?: string;
  storeName?: string;
  imageUrl?: string;
};

/**
 * Map AI ideas onto gift cards with reliable Buy links:
 * 1) catalogId → verified catalog PDP
 * 2) AI url if it sanitizes as a product page
 * 3) fuzzy match to an unused catalog PDP
 * Unused catalog products can backfill the pool so most cards keep Buy.
 */
export function mapIdeasWithReliableBuyLinks(
  ideas: AiIdeaInput[],
  poolSize: number,
): GiftResultIdea[] {
  const usedCatalogIds = new Set<string>();
  const mapped: GiftResultIdea[] = [];

  for (const [index, idea] of ideas.entries()) {
    if (mapped.length >= poolSize) break;

    const name = (idea.name || "").trim() || `Gift idea ${index + 1}`;
    const fromId = catalogById(idea.catalogId || idea.id);
    let catalogHit: GiftIdea | null = null;
    let buy: BuyLink | null = null;

    if (fromId && resolveBuyLink(fromId) && !usedCatalogIds.has(fromId.id)) {
      catalogHit = fromId;
      buy = resolveBuyLink(fromId);
    } else {
      buy = resolveBuyLink({
        name,
        url: idea.url,
        storeName: idea.storeName,
      });
      if (!buy) {
        catalogHit = matchCatalogProduct(
          {
            name,
            category: idea.category,
            priceApprox: Number(idea.priceApprox) || undefined,
          },
          usedCatalogIds,
        );
        if (catalogHit) buy = resolveBuyLink(catalogHit);
      }
    }

    if (catalogHit) usedCatalogIds.add(catalogHit.id);

    // When the buy URL comes from the catalog, show that catalog product name
    // so the card title matches the PDP the shopper opens.
    const displayName = catalogHit ? catalogHit.name : name;

    mapped.push({
      id: catalogHit?.id || idea.id || `ai-${index}`,
      name: displayName,
      whyItFits:
        idea.whyItFits ||
        catalogHit?.whyItFits ||
        "A thoughtful match for this request.",
      priceApprox:
        (Number(idea.priceApprox) > 0 ? Number(idea.priceApprox) : 0) ||
        catalogHit?.priceApprox ||
        0,
      category: idea.category || catalogHit?.category || "Gift",
      matchScore: Number(idea.matchScore) || 80 - index,
      url: buy?.url ?? null,
      storeName: buy?.storeName ?? null,
      imageUrl:
        sanitizeImageUrl(idea.imageUrl) ||
        sanitizeImageUrl(catalogHit?.imageUrl) ||
        null,
    });
  }

  // Backfill with unused catalog products that have Buy links so the browse
  // pool isn't mostly Buy-less when the model omits urls/catalogIds.
  if (mapped.length < poolSize) {
    const remaining = catalogProductsWithBuyLinks().filter(
      (gift) => !usedCatalogIds.has(gift.id),
    );
    for (const gift of remaining) {
      if (mapped.length >= poolSize) break;
      const buy = resolveBuyLink(gift);
      if (!buy) continue;
      usedCatalogIds.add(gift.id);
      mapped.push({
        id: gift.id,
        name: gift.name,
        whyItFits: gift.whyItFits,
        priceApprox: gift.priceApprox,
        category: gift.category,
        matchScore: Math.max(20, 55 - mapped.length),
        url: buy.url,
        storeName: buy.storeName,
        imageUrl: sanitizeImageUrl(gift.imageUrl),
      });
    }
  }

  // Last pass: attach catalog PDPs to any remaining Buy-less cards that can match.
  for (let i = 0; i < mapped.length; i += 1) {
    const card = mapped[i];
    if (card.url) continue;
    const hit = matchCatalogProduct(
      {
        name: card.name,
        category: card.category,
        priceApprox: card.priceApprox,
      },
      usedCatalogIds,
    );
    if (!hit) continue;
    const buy = resolveBuyLink(hit);
    if (!buy) continue;
    usedCatalogIds.add(hit.id);
    mapped[i] = {
      ...card,
      id: card.id.startsWith("ai-") ? hit.id : card.id,
      url: buy.url,
      storeName: buy.storeName,
      imageUrl: card.imageUrl || sanitizeImageUrl(hit.imageUrl),
    };
  }

  return mapped.slice(0, poolSize);
}

/** Share of ideas that have a concrete Buy URL (0–1). */
export function buyLinkCoverage(ideas: GiftResultIdea[]): number {
  if (!ideas.length) return 0;
  return ideas.filter((idea) => Boolean(idea.url)).length / ideas.length;
}
