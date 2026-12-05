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

  let likeHits = 0;
  for (const like of parsed.likes) {
    const likeTokens = tokenize(like);
    let hitThisLike = false;
    for (const tag of gift.tags) {
      if (tag === like || like.includes(tag) || tag.includes(like)) {
        score += 18;
        hitThisLike = true;
      } else if (likeTokens.some((t) => tag.includes(t) || t.includes(tag))) {
        score += 10;
        hitThisLike = true;
      }
    }
    if (gift.name.toLowerCase().includes(like) || gift.category.toLowerCase().includes(like)) {
      score += 6;
      hitThisLike = true;
    }
    if (hitThisLike) likeHits += 1;
  }

  for (const tag of gift.tags) {
    if (rawTokens.has(tag)) score += 5;
  }

  // Prefer items that actually touch stated likes when likes were provided.
  if (parsed.likes.length >= 2 && likeHits === 0) {
    score -= 25;
  } else if (likeHits >= 2) {
    score += 12;
  }

  // Light baseline so something always ranks.
  score += 1;
  return score;
}

function overlappingLikes(gift: GiftIdea, likes: string[]): string[] {
  const hits: string[] = [];
  for (const like of likes) {
    const tokens = tokenize(like);
    const matched = gift.tags.some(
      (tag) =>
        tag === like ||
        like.includes(tag) ||
        tag.includes(like) ||
        tokens.some((t) => tag.includes(t) || t.includes(tag)),
    );
    if (matched && !hits.includes(like)) hits.push(like);
  }
  return hits.slice(0, 3);
}

function buildWhy(gift: GiftIdea, parsed: ParsedGiftQuery): string {
  const liked = overlappingLikes(gift, parsed.likes);
  if (liked.length) {
    return `${gift.whyItFits} Speaks to their love of ${liked.join(", ")}.`;
  }
  if (parsed.recipient && parsed.occasion) {
    return `${gift.whyItFits} A thoughtful pick for your ${parsed.recipient} this ${parsed.occasion}.`;
  }
  if (parsed.recipient) {
    return `${gift.whyItFits} A thoughtful pick for your ${parsed.recipient}.`;
  }
  return gift.whyItFits;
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
