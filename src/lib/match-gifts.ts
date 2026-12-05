import { GIFT_CATALOG } from "./catalog";
import type { GiftIdea, GiftSearchResult, ParsedGiftQuery } from "./types";

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 2);
}

function scoreGift(gift: GiftIdea, parsed: ParsedGiftQuery): number {
  let score = 0;
  const rawTokens = new Set(tokenize(parsed.raw));

  if (parsed.budgetMax != null) {
    if (gift.priceApprox > parsed.budgetMax) return -1;
    // Prefer gifts that use a meaningful share of the budget without maxing out.
    const ratio = gift.priceApprox / parsed.budgetMax;
    if (ratio >= 0.2 && ratio <= 0.85) score += 8;
    else if (ratio < 0.2) score += 2;
    else score += 4;
  }

  if (parsed.occasion && gift.occasions.includes(parsed.occasion)) score += 12;
  if (parsed.recipient && gift.recipients.includes(parsed.recipient)) score += 14;

  for (const like of parsed.likes) {
    const likeTokens = tokenize(like);
    for (const tag of gift.tags) {
      if (tag === like || like.includes(tag) || tag.includes(like)) {
        score += 18;
      } else if (likeTokens.some((t) => tag.includes(t) || t.includes(tag))) {
        score += 10;
      }
    }
    if (gift.name.toLowerCase().includes(like) || gift.category.toLowerCase().includes(like)) {
      score += 6;
    }
  }

  for (const tag of gift.tags) {
    if (rawTokens.has(tag)) score += 5;
  }

  // Light baseline so something always ranks.
  score += 1;
  return score;
}

function buildWhy(gift: GiftIdea, parsed: ParsedGiftQuery): string {
  const bits: string[] = [];
  if (parsed.recipient) bits.push(`for your ${parsed.recipient}`);
  if (parsed.occasion) bits.push(`for ${parsed.occasion}`);
  if (parsed.likes.length) {
    const top = parsed.likes.slice(0, 3).join(", ");
    bits.push(`echoing ${top}`);
  }
  if (parsed.budgetMax) bits.push(`comfortably under $${parsed.budgetMax}`);

  if (!bits.length) return gift.whyItFits;
  return `${gift.whyItFits} A strong match ${bits.join(" · ")}.`;
}

export function matchSampleCatalog(parsed: ParsedGiftQuery): GiftSearchResult {
  const ranked = GIFT_CATALOG.map((gift) => {
    const matchScore = scoreGift(gift, parsed);
    return {
      id: gift.id,
      name: gift.name,
      whyItFits: buildWhy(gift, parsed),
      priceApprox: gift.priceApprox,
      category: gift.category,
      matchScore,
    };
  })
    .filter((g) => g.matchScore >= 0)
    .sort((a, b) => b.matchScore - a.matchScore)
    .slice(0, 6);

  return {
    ideas: ranked,
    parsed,
    provider: "sample",
    note: "Sample catalog match — add an AI API key later for richer ideas.",
  };
}
