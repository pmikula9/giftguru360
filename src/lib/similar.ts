import { isSearchStyleUrl } from "./buy-links";
import type { GiftResultIdea, SimilarGiftSeed } from "./types";

export type { SimilarGiftSeed };

/** Collapse a gift title for exact-duplicate checks. */
export function normalizeGiftTitle(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(the|a|an|set|of|for|and)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Host + path identity for concrete product pages (not search URLs). */
export function normalizeProductIdentity(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (!/^https?:$/i.test(parsed.protocol)) return null;
    if (isSearchStyleUrl(url)) return null;
    const host = parsed.hostname.replace(/^www\./i, "").toLowerCase();
    const path = parsed.pathname.replace(/\/+$/, "").toLowerCase();
    return `${host}${path}`;
  } catch {
    return null;
  }
}

export function isSameGiftIdentity(
  candidate: { id?: string; name: string; url?: string | null },
  seed: SimilarGiftSeed,
): boolean {
  if (seed.id && candidate.id && seed.id === candidate.id) return true;

  const seedTitle = normalizeGiftTitle(seed.name);
  const candidateTitle = normalizeGiftTitle(candidate.name);
  if (seedTitle && candidateTitle && seedTitle === candidateTitle) return true;

  const seedProduct = normalizeProductIdentity(seed.url);
  const candidateProduct = normalizeProductIdentity(candidate.url ?? undefined);
  if (seedProduct && candidateProduct && seedProduct === candidateProduct) return true;

  return false;
}

export function filterOutSeedMatches(
  ideas: GiftResultIdea[],
  seed: SimilarGiftSeed,
): GiftResultIdea[] {
  return ideas.filter((idea) => !isSameGiftIdentity(idea, seed));
}

/** Normalize storefront category labels into a stable genre key. */
export function normalizeGenreCategory(category: string | undefined): string {
  const raw = (category || "").trim().toLowerCase();
  if (!raw) return "";
  if (raw.includes("food") || raw.includes("drink")) return "food-drink";
  if (raw.includes("beauty") || raw.includes("skincare") || raw.includes("fragrance")) {
    return "beauty";
  }
  if (raw.includes("fashion") || raw.includes("apparel") || raw.includes("clothing")) {
    return "fashion";
  }
  if (raw.includes("accessor")) return "accessories";
  if (raw.includes("jewel")) return "jewelry";
  if (raw.includes("tech") || raw.includes("gadget") || raw.includes("electronic")) {
    return "tech";
  }
  // China / porcelain / dinnerware must share one aisle. Invent often labels
  // "Dinnerware" while search-first returns "China" / "Porcelain" — treating
  // those as different genres wiped shoppable PDPs from Find similar.
  if (
    raw.includes("china") ||
    raw.includes("porcelain") ||
    raw.includes("dinnerware") ||
    raw.includes("tableware") ||
    raw.includes("crockery") ||
    raw.includes("stoneware") ||
    raw.includes("earthenware")
  ) {
    return "home";
  }
  if (raw.includes("kitchen") || raw.includes("cook")) return "kitchen";
  if (raw.includes("home") || raw.includes("decor")) return "home";
  if (raw.includes("sport") || raw.includes("fitness") || raw.includes("outdoor")) {
    return "sports";
  }
  if (raw.includes("experience") || raw.includes("class") || raw.includes("ticket")) {
    return "experience";
  }
  if (raw.includes("book")) return "books";
  if (raw.includes("kid") || raw.includes("toy") || raw.includes("child")) return "kids";
  if (raw.includes("stationer") || raw.includes("journal") || raw.includes("paper")) {
    return "stationery";
  }
  return raw.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

/**
 * Finer product-type family inside a category (e.g. Beauty → skincare vs fragrance).
 * Used so Find similar stays in the same product lane, not just the broad aisle.
 */
const PRODUCT_TYPE_HINTS: Array<{ type: string; patterns: RegExp[] }> = [
  {
    type: "skincare",
    patterns: [
      /\bskincare\b/i,
      /\bskin\s*care\b/i,
      /\bserums?\b/i,
      /\bmoisturizers?\b/i,
      /\bcleansers?\b/i,
      /\btoners?\b/i,
      /\bretinol\b/i,
      /\bface\s*masks?\b/i,
    ],
  },
  {
    type: "fragrance",
    patterns: [
      /\bperfumes?\b/i,
      /\bfragrances?\b/i,
      /\bcolognes?\b/i,
      /\beau\s*de\b/i,
    ],
  },
  {
    type: "watch",
    patterns: [/\bwatches?\b/i, /\btimepieces?\b/i],
  },
  {
    type: "bag",
    patterns: [/\btotes?\b/i, /\bhandbags?\b/i, /\bpurses?\b/i, /\bbackpacks?\b/i, /\bbriefcases?\b/i],
  },
  {
    type: "cashmere",
    patterns: [/\bcashmere\b/i],
  },
  {
    type: "china",
    patterns: [
      /\bchina\b/i,
      /\bporcelain\b/i,
      /\bdinnerware\b/i,
      /\btableware\b/i,
      /\bcrockery\b/i,
      /\bstoneware\b/i,
      /\bearthenware\b/i,
      /\bdinner\s*plates?\b/i,
      /\btea\s*sets?\b/i,
      /\bserving\s*(dish|dishes|bowl|bowls|platter|platters|tray|trays)\b/i,
      /\bsoup\s*plates?\b/i,
      /\bsalad\s*plates?\b/i,
    ],
  },
  {
    type: "headphones",
    patterns: [/\bheadphones?\b/i, /\bearbuds?\b/i, /\bearphones?\b/i],
  },
  {
    type: "coffee",
    patterns: [/\bcoffee\b/i, /\bespresso\b/i],
  },
  {
    type: "wine",
    patterns: [/\bwines?\b/i, /\bchampagnes?\b/i],
  },
  {
    type: "golf",
    patterns: [/\bgolf\b/i],
  },
  {
    type: "jewelry",
    patterns: [/\bearrings?\b/i, /\bnecklaces?\b/i, /\bbracelets?\b/i, /\brings?\b/i, /\bpearls?\b/i],
  },
];

function haystackForGenre(item: {
  name?: string;
  category?: string;
  whyItFits?: string;
  tags?: string[];
}): string {
  return [item.name, item.category, item.whyItFits, ...(item.tags || [])]
    .filter(Boolean)
    .join(" ");
}

export function inferProductType(item: {
  name?: string;
  category?: string;
  whyItFits?: string;
  tags?: string[];
}): string | null {
  const hay = haystackForGenre(item);
  for (const entry of PRODUCT_TYPE_HINTS) {
    if (entry.patterns.some((p) => p.test(hay))) return entry.type;
  }
  return null;
}

export type GenreSignature = {
  category: string;
  productType: string | null;
};

/** Resolve the genre lane a seed or candidate must stay inside. */
export function resolveGenreSignature(item: {
  name?: string;
  category?: string;
  whyItFits?: string;
  tags?: string[];
}): GenreSignature {
  let category = normalizeGenreCategory(item.category);
  const productType = inferProductType(item);

  // If category was missing, infer a broad aisle from product type.
  if (!category && productType) {
    if (productType === "skincare" || productType === "fragrance") category = "beauty";
    else if (productType === "watch" || productType === "bag" || productType === "cashmere") {
      category = productType === "watch" ? "accessories" : "fashion";
    } else if (productType === "headphones") category = "tech";
    else if (productType === "coffee" || productType === "wine") category = "food-drink";
    else if (productType === "golf") category = "sports";
    else if (productType === "jewelry") category = "jewelry";
    else if (productType === "china") category = "home";
  }

  return { category, productType };
}

/**
 * Product types that must not mix inside the same aisle
 * (skincare ≠ perfume; headphones ≠ unrelated tech gadgets).
 * Material cues like "cashmere" stay soft — category match is enough.
 */
const STRICT_PRODUCT_TYPES = new Set([
  "skincare",
  "fragrance",
  "headphones",
  "watch",
  "golf",
  "coffee",
  "wine",
]);

export type SameGenreOptions = {
  /**
   * When true (default), strict product types (skincare, fragrance, …) must match.
   * Set false to relax to category-only — used as a thin-catalog fallback.
   */
  requireProductType?: boolean;
};

/**
 * Hard same-genre check for Find similar:
 * - same category/aisle when known (Fashion stays Fashion, not Tech)
 * - for strict product types (skincare, fragrance, …), candidate must share that type
 */
export function isSameGenreFamily(
  seed: SimilarGiftSeed & { tags?: string[] },
  candidate: {
    name: string;
    category?: string;
    whyItFits?: string;
    tags?: string[];
  },
  options?: SameGenreOptions,
): boolean {
  const requireProductType = options?.requireProductType !== false;
  const seedGenre = resolveGenreSignature(seed);
  const candGenre = resolveGenreSignature(candidate);

  if (seedGenre.category && candGenre.category) {
    if (seedGenre.category !== candGenre.category) return false;
  } else if (seedGenre.category && !candGenre.category) {
    return false;
  }

  // Always block conflicting strict types (skincare ≠ fragrance), even on
  // category-only fallback — never treat perfume as a skincare stand-in.
  if (
    seedGenre.productType &&
    candGenre.productType &&
    STRICT_PRODUCT_TYPES.has(seedGenre.productType) &&
    STRICT_PRODUCT_TYPES.has(candGenre.productType) &&
    seedGenre.productType !== candGenre.productType
  ) {
    return false;
  }

  if (
    requireProductType &&
    seedGenre.productType &&
    STRICT_PRODUCT_TYPES.has(seedGenre.productType)
  ) {
    // Strict mode: candidate must share the typed lane (not merely same aisle).
    if (candGenre.productType !== seedGenre.productType) return false;
  }

  // If we still have no category and no product type on the seed, allow
  // token-overlap paths to decide (score layer); do not hard-block.
  if (!seedGenre.category && !seedGenre.productType) return true;

  return true;
}

/** Drop Find-similar ideas that left the seed's genre/category lane. */
export function filterToSameGenre(
  ideas: GiftResultIdea[],
  seed: SimilarGiftSeed,
  options?: SameGenreOptions,
): GiftResultIdea[] {
  const strict = ideas.filter((idea) =>
    isSameGenreFamily(
      seed,
      {
        name: idea.name,
        category: idea.category,
        whyItFits: idea.whyItFits,
      },
      { requireProductType: options?.requireProductType !== false },
    ),
  );
  if (strict.length || options?.requireProductType === false) return strict;

  // Thin result set: keep same category aisle, still never cross genres.
  return ideas.filter((idea) =>
    isSameGenreFamily(
      seed,
      {
        name: idea.name,
        category: idea.category,
        whyItFits: idea.whyItFits,
      },
      { requireProductType: false },
    ),
  );
}

/** Soft price band around a known price (±50%, at least ±$25). */
export function priceBand(priceApprox: number | undefined): {
  min: number;
  max: number;
} | null {
  if (priceApprox == null || !Number.isFinite(priceApprox) || priceApprox <= 0) {
    return null;
  }
  const pad = Math.max(priceApprox * 0.5, 25);
  return {
    min: Math.max(0, priceApprox - pad),
    max: priceApprox + pad,
  };
}

export function tokenizeSimilarity(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 2);
}

/**
 * Build a Find-similar prompt brief from the idea itself.
 * Title, why-it-fits, category/genre, and price band are enough — a Buy/PDP
 * URL or image is never required to seed alternatives.
 */
export function buildSimilarSeedBrief(seed: SimilarGiftSeed): string {
  const genre = resolveGenreSignature(seed);
  const band = priceBand(seed.priceApprox);
  const lines = [
    `Selected idea (seed alternatives from these attributes — a product page is NOT required):`,
    `- Title: ${seed.name}`,
    seed.whyItFits ? `- Why it fits: ${seed.whyItFits}` : null,
    seed.category || genre.category
      ? `- Category/genre: ${seed.category || genre.category}`
      : null,
    genre.productType ? `- Product type lane: ${genre.productType}` : null,
    typeof seed.priceApprox === "number" && seed.priceApprox > 0
      ? `- Approx price: $${Math.round(seed.priceApprox)}${
          band ? ` (prefer nearby band ~$${Math.round(band.min)}–$${Math.round(band.max)})` : ""
        }`
      : null,
    seed.url
      ? `- Optional product page (identity only; do not require it): ${seed.url}`
      : `- Product page: none — invent similar alternatives from the title/why/category/price above`,
    seed.id ? `- Seed id (exclude exact match): ${seed.id}` : null,
  ];
  return lines.filter(Boolean).join("\n");
}

const SIMILAR_NAME_MODIFIERS = [
  "Refined",
  "Artisan",
  "Heritage",
  "Modern",
  "Travel-ready",
  "Everyday",
  "Statement",
  "Compact",
  "Elevated",
  "Hand-finished",
  "Classic",
  "Lightweight",
];

/**
 * Last-resort similar ideas invented from the seed text alone when AI is down
 * and the sample catalog has nothing in the same genre. No Buy URLs — idea
 * cards stay visible; Find similar still returns same-lane alternatives.
 */
export function inventSimilarIdeasFromSeed(
  seed: SimilarGiftSeed,
  limit: number,
): GiftResultIdea[] {
  const genre = resolveGenreSignature(seed);
  const category =
    (seed.category || "").trim() ||
    genre.category ||
    genre.productType ||
    "Gift";
  const basePrice =
    typeof seed.priceApprox === "number" && seed.priceApprox > 0
      ? seed.priceApprox
      : 75;
  const core = seed.name.replace(/\s+/g, " ").trim();
  const whyHint = (seed.whyItFits || "").trim();
  const ideas: GiftResultIdea[] = [];

  for (let i = 0; i < Math.min(limit, SIMILAR_NAME_MODIFIERS.length); i += 1) {
    const modifier = SIMILAR_NAME_MODIFIERS[i];
    const name = `${modifier} take on ${core}`.slice(0, 120);
    if (isSameGiftIdentity({ name, id: `seed-alt-${i}` }, seed)) continue;
    const priceApprox = Math.max(
      15,
      Math.round(basePrice * (0.7 + (i % 5) * 0.12)),
    );
    ideas.push({
      id: `seed-alt-${i}-${normalizeGiftTitle(name).slice(0, 40).replace(/\s+/g, "-") || i}`,
      name,
      whyItFits: whyHint
        ? `Same ${category.toLowerCase()} lane as ${core} — ${whyHint}`
        : `A neighboring ${category.toLowerCase()} alternative to ${core} in a similar price band.`,
      priceApprox,
      category,
      matchScore: Math.max(40, 78 - i * 3),
      url: null,
      storeName: null,
      imageUrl: null,
    });
  }

  return ideas;
}
