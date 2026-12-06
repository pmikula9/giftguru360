import { resolveBuyLink } from "./buy-links";
import { GIFT_CATALOG } from "./catalog";
import { sanitizeImageUrl } from "./image-urls";
import { RESULT_POOL_SIZE } from "./pagination";
import {
  isSameGiftIdentity,
  priceBand,
  tokenizeSimilarity,
} from "./similar";
import type {
  GiftIdea,
  GiftSearchResult,
  ParsedGiftQuery,
  SimilarGiftSeed,
} from "./types";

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

  // Distinctive taste words should outweigh broad "fashion"/"european" alone.
  const distinctive = ["cashmere", "china", "porcelain", "silk", "perfume", "golf"];
  for (const word of distinctive) {
    if (parsed.likes.some((like) => like.includes(word)) && gift.tags.some((tag) => tag.includes(word))) {
      score += 16;
    }
  }

  // Light baseline so something always ranks.
  score += 1;
  return score;
}

function overlappingLikes(gift: GiftIdea, likes: string[]): string[] {
  // Prefer shorter distinctive likes; skip compounds already covered by parts.
  const ordered = [...likes].sort((a, b) => a.length - b.length);
  const hits: string[] = [];
  for (const like of ordered) {
    if (hits.some((h) => like.includes(h))) continue;
    const tokens = tokenize(like);
    const matched = gift.tags.some(
      (tag) =>
        tag === like ||
        like.includes(tag) ||
        tag.includes(like) ||
        tokens.some((t) => tag.includes(t) || t.includes(tag)),
    );
    if (matched) hits.push(like);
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
    const buy = resolveBuyLink({
      name: gift.name,
      url: gift.url,
      storeName: gift.storeName,
    });
    return {
      id: gift.id,
      name: gift.name,
      whyItFits: buildWhy(gift, parsed),
      priceApprox: gift.priceApprox,
      category: gift.category,
      matchScore,
      url: buy?.url ?? null,
      storeName: buy?.storeName ?? null,
      imageUrl: sanitizeImageUrl(gift.imageUrl),
    };
  })
    .filter((g) => g.matchScore >= 0)
    .sort((a, b) => b.matchScore - a.matchScore)
    .slice(0, RESULT_POOL_SIZE);

  return {
    status: "results",
    ideas: ranked,
    parsed,
    provider: "sample",
    note: "Sample catalog match — add an AI API key later for richer ideas.",
  };
}

function scoreSimilarGift(gift: GiftIdea, seed: SimilarGiftSeed): number {
  if (isSameGiftIdentity(gift, seed)) return -1;

  let score = 0;
  const seedCategory = (seed.category || "").trim().toLowerCase();
  if (seedCategory && gift.category.toLowerCase() === seedCategory) {
    score += 28;
  }

  const band = priceBand(seed.priceApprox);
  if (band) {
    if (gift.priceApprox < band.min || gift.priceApprox > band.max) {
      // Soft penalty — keep distant prices only if other signals are strong.
      score -= 18;
    } else {
      const center = seed.priceApprox ?? gift.priceApprox;
      const distance = Math.abs(gift.priceApprox - center) / Math.max(center, 1);
      if (distance <= 0.2) score += 16;
      else if (distance <= 0.35) score += 10;
      else score += 6;
    }
  }

  const seedText = [
    seed.name,
    seed.category || "",
    seed.whyItFits || "",
  ].join(" ");
  const seedTokens = new Set(tokenizeSimilarity(seedText));
  const giftTokens = new Set([
    ...tokenizeSimilarity(gift.name),
    ...tokenizeSimilarity(gift.category),
    ...gift.tags,
  ]);

  let overlap = 0;
  for (const token of seedTokens) {
    if (giftTokens.has(token)) {
      overlap += 1;
      score += 8;
    } else if ([...giftTokens].some((t) => t.includes(token) || token.includes(t))) {
      overlap += 1;
      score += 4;
    }
  }

  if (overlap === 0) score -= 20;
  else if (overlap >= 3) score += 12;

  // Prefer same occasion/recipient neighborhood when the catalog item is close.
  score += 1;
  return score;
}

function buildSimilarWhy(gift: GiftIdea, seed: SimilarGiftSeed): string {
  const bits: string[] = [];
  if (seed.category && gift.category.toLowerCase() === seed.category.toLowerCase()) {
    bits.push(`same ${gift.category.toLowerCase()} lane`);
  }
  const band = priceBand(seed.priceApprox);
  if (band && gift.priceApprox >= band.min && gift.priceApprox <= band.max) {
    bits.push("nearby price");
  }
  const overlap = gift.tags.filter((tag) =>
    tokenizeSimilarity(seed.name).some(
      (t) => tag.includes(t) || t.includes(tag),
    ),
  );
  if (overlap.length) {
    bits.push(`shares ${overlap.slice(0, 2).join(", ")}`);
  }

  const relation =
    bits.length > 0
      ? `Similar to ${seed.name} (${bits.join(", ")}).`
      : `A close alternative to ${seed.name}.`;
  return `${relation} ${gift.whyItFits}`;
}

/**
 * Sample-catalog “find similar”: same category / style / use / price band,
 * never the exact seed item (id, title, or product page).
 */
export function matchSimilarSampleCatalog(
  seed: SimilarGiftSeed,
  parsed: ParsedGiftQuery,
): GiftSearchResult {
  const ranked = GIFT_CATALOG.map((gift) => {
    const matchScore = scoreSimilarGift(gift, seed);
    const buy = resolveBuyLink({
      name: gift.name,
      url: gift.url,
      storeName: gift.storeName,
    });
    return {
      id: gift.id,
      name: gift.name,
      whyItFits: buildSimilarWhy(gift, seed),
      priceApprox: gift.priceApprox,
      category: gift.category,
      matchScore,
      url: buy?.url ?? null,
      storeName: buy?.storeName ?? null,
      imageUrl: sanitizeImageUrl(gift.imageUrl),
    };
  })
    .filter((g) => g.matchScore >= 8)
    .sort((a, b) => b.matchScore - a.matchScore)
    .slice(0, RESULT_POOL_SIZE);

  return {
    status: "results",
    ideas: ranked,
    parsed,
    provider: "sample",
    similarTo: { id: seed.id, name: seed.name },
    note: `Similar picks to “${seed.name}” from GiftGuru360’s starter gift list.`,
  };
}
