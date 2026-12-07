import { resolveBuyLink } from "./buy-links";
import { GIFT_CATALOG } from "./catalog";
import { sanitizeImageUrl } from "./image-urls";
import { RESULT_POOL_SIZE } from "./pagination";
import { applyDiversityRanking } from "./diversity";
import {
  buildPersonalizationBrief,
  personalizeWhyItFits,
  specificityBoost,
} from "./personalize";
import {
  inventSimilarIdeasFromSeed,
  isSameGenreFamily,
  isSameGiftIdentity,
  priceBand,
  resolveGenreSignature,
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
  if (parsed.likes.length > 0 && likeHits === 0) {
    score -= parsed.likes.length >= 2 ? 45 : 35;
  } else if (likeHits >= 2) {
    score += 18;
  } else if (likeHits === 1 && parsed.likes.length >= 2) {
    // Partial hit — keep but below multi-hit ideas.
    score += 4;
  }

  // Distinctive taste words should outweigh broad "fashion"/"european" alone.
  const distinctive = [
    "cashmere",
    "china",
    "porcelain",
    "silk",
    "perfume",
    "golf",
    "leather",
    "travel",
    "skincare",
    "yoga",
    "coffee",
    "tea",
    "gardening",
    "photography",
  ];
  for (const word of distinctive) {
    if (
      parsed.likes.some((like) => like.includes(word)) &&
      gift.tags.some((tag) => tag.includes(word))
    ) {
      score += 18;
    }
  }

  // Soft-penalize avoided categories/tags from the request.
  for (const avoid of parsed.avoidances || []) {
    const avoidTokens = tokenize(avoid);
    if (
      gift.tags.some(
        (tag) =>
          tag.includes(avoid) ||
          avoid.includes(tag) ||
          avoidTokens.some((t) => tag.includes(t)),
      ) ||
      gift.name.toLowerCase().includes(avoid) ||
      gift.category.toLowerCase().includes(avoid)
    ) {
      score -= 40;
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
  const who = parsed.recipient ? `your ${parsed.recipient}` : "them";
  const productAngle = gift.whyItFits.replace(/\s+/g, " ").trim();

  let draft: string;
  if (liked.length) {
    draft = `${gift.name} fits ${who}'s love of ${liked.join(", ")} — ${productAngle}`;
  } else if (parsed.recipient && parsed.occasion) {
    draft = `For ${who} this ${parsed.occasion}: ${productAngle}`;
  } else if (parsed.recipient) {
    draft = `For ${who}: ${productAngle}`;
  } else if (parsed.occasion) {
    draft = `${parsed.occasion} angle: ${productAngle}`;
  } else {
    draft = productAngle;
  }

  if (parsed.budgetMax != null && gift.priceApprox <= parsed.budgetMax) {
    draft += ` Stays under $${parsed.budgetMax}.`;
  }

  return personalizeWhyItFits(draft, parsed, {
    productName: gift.name,
    category: gift.category,
  });
}

export function matchSampleCatalog(parsed: ParsedGiftQuery): GiftSearchResult {
  const ranked = GIFT_CATALOG.map((gift) => {
    const whyItFits = buildWhy(gift, parsed);
    const matchScore =
      scoreGift(gift, parsed) +
      specificityBoost(
        {
          name: gift.name,
          whyItFits,
          category: gift.category,
        },
        parsed,
        gift.tags,
      );
    const buy = resolveBuyLink({
      name: gift.name,
      url: gift.url,
      storeName: gift.storeName,
    });
    return {
      id: gift.id,
      name: gift.name,
      whyItFits,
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

  const brief = buildPersonalizationBrief(parsed);
  return {
    status: "results",
    ideas: applyDiversityRanking(ranked, parsed, brief),
    parsed,
    provider: "sample",
    note: "Starter gift list (opt-in fallback) — same small set for everyone, not AI-tailored to this person.",
  };
}

function scoreSimilarGift(
  gift: GiftIdea,
  seed: SimilarGiftSeed,
  options?: { requireProductType?: boolean },
): number {
  if (isSameGiftIdentity(gift, seed)) return -1;
  // Hard genre/category gate — never cross aisles (skincare ≠ fashion, etc.).
  if (
    !isSameGenreFamily(
      seed,
      {
        name: gift.name,
        category: gift.category,
        whyItFits: gift.whyItFits,
        tags: gift.tags,
      },
      { requireProductType: options?.requireProductType !== false },
    )
  ) {
    return -1;
  }

  let score = 0;
  const seedGenre = resolveGenreSignature(seed);
  const giftGenre = resolveGenreSignature({
    name: gift.name,
    category: gift.category,
    whyItFits: gift.whyItFits,
    tags: gift.tags,
  });
  if (seedGenre.category && giftGenre.category === seedGenre.category) {
    score += 36;
  }
  if (
    seedGenre.productType &&
    giftGenre.productType &&
    seedGenre.productType === giftGenre.productType
  ) {
    score += 22;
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

function buildSimilarWhy(
  gift: GiftIdea,
  seed: SimilarGiftSeed,
  parsed: ParsedGiftQuery,
): string {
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
      ? `Similar to ${seed.name} (${bits.join(", ")})`
      : `A close alternative to ${seed.name}`;
  const draft = `${relation} — ${gift.whyItFits}`;
  return personalizeWhyItFits(draft, parsed, {
    productName: gift.name,
    category: gift.category,
  });
}

/**
 * Sample-catalog “find similar”: same genre/category (hard), nearby style/price,
 * never the exact seed item (id, title, or product page).
 */
export function matchSimilarSampleCatalog(
  seed: SimilarGiftSeed,
  parsed: ParsedGiftQuery,
): GiftSearchResult {
  const seedGenre = resolveGenreSignature(seed);

  const rankWith = (requireProductType: boolean) =>
    GIFT_CATALOG.map((gift) => {
      const baseScore = scoreSimilarGift(gift, seed, { requireProductType });
      // Hard rejects (same item / wrong genre) stay out — do not let boosts revive them.
      if (baseScore < 0) {
        return {
          id: gift.id,
          name: gift.name,
          whyItFits: "",
          priceApprox: gift.priceApprox,
          category: gift.category,
          matchScore: -1,
          url: null,
          storeName: null,
          imageUrl: null as string | null,
        };
      }
      const whyItFits = buildSimilarWhy(gift, seed, parsed);
      const matchScore =
        baseScore +
        specificityBoost(
          {
            name: gift.name,
            whyItFits,
            category: gift.category,
          },
          parsed,
          gift.tags,
        );
      const buy = resolveBuyLink({
        name: gift.name,
        url: gift.url,
        storeName: gift.storeName,
      });
      return {
        id: gift.id,
        name: gift.name,
        whyItFits,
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

  // Prefer strict product-type matches; if the catalog is too thin, stay in the
  // same category aisle (still never Fashion for a Beauty/skincare seed).
  let ranked = rankWith(true);
  let usedStrictType = true;
  if (!ranked.length && seedGenre.category) {
    ranked = rankWith(false);
    usedStrictType = false;
  }

  const lane =
    (usedStrictType ? seedGenre.productType : null) ||
    seed.category ||
    seedGenre.category ||
    "nearby";

  // No same-genre catalog hits (common for unique AI ideas outside the sample
  // list): invent alternatives from the seed title/why/category/price so Find
  // similar never depends on a Buy/PDP URL or a fixed allowlist.
  if (!ranked.length) {
    const invented = inventSimilarIdeasFromSeed(seed, RESULT_POOL_SIZE).map(
      (idea) => ({
        ...idea,
        whyItFits: personalizeWhyItFits(idea.whyItFits, parsed, {
          productName: idea.name,
          category: idea.category,
        }),
      }),
    );
    return {
      status: "results",
      ideas: invented,
      parsed,
      provider: "sample",
      similarTo: { id: seed.id, name: seed.name },
      note: `Similar ${lane} ideas to “${seed.name}” seeded from the idea itself (sample list had no same-genre matches).`,
    };
  }

  return {
    status: "results",
    ideas: ranked,
    parsed,
    provider: "sample",
    similarTo: { id: seed.id, name: seed.name },
    note: `Similar ${lane} picks to “${seed.name}” from GiftGuru360’s starter gift list.`,
  };
}
