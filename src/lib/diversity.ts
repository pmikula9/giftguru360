import { PAGE_SIZE } from "./pagination";
import {
  inferProductType,
  normalizeGiftTitle,
  tokenizeSimilarity,
} from "./similar";
import type { GiftResultIdea, ParsedGiftQuery } from "./types";

/** Soft brand-repeat cap on the first results page. */
const MAX_BRAND_ON_FIRST_PAGE = 2;

/** Token-overlap threshold for near-duplicate titles (Jaccard). */
const TITLE_NEAR_DUP_JACCARD = 0.72;

/**
 * Soft floor so aggressive near-dupe collapse never wipes the browseable pool.
 * Clones beyond this still append at the end rather than disappear.
 */
const MIN_UNIQUE_BEFORE_DEFER = Math.min(PAGE_SIZE, 8);

const BRAND_STOP = new Set([
  "the",
  "a",
  "an",
  "set",
  "of",
  "for",
  "and",
  "with",
  "by",
  "new",
  "classic",
  "mini",
  "max",
  "pro",
]);

const COLOR_SIZE_FILLER = new Set([
  "black",
  "white",
  "navy",
  "beige",
  "cream",
  "grey",
  "gray",
  "brown",
  "red",
  "blue",
  "green",
  "pink",
  "gold",
  "silver",
  "small",
  "medium",
  "large",
  "xl",
  "xxl",
  "mini",
  "petite",
  "oversized",
]);

const GENERIC_WHY_PATTERNS: RegExp[] = [
  /\bthoughtful(?:\s+gift|\s+pick|\s+match)?\b/i,
  /\bperfect(?:\s+gift|\s+for\s+anyone|\s+present)?\b/i,
  /\bgreat\s+gift\b/i,
  /\bideal\s+(?:gift|present|pick)\b/i,
  /\bthey(?:'|’)?ll\s+love\s+it\b/i,
  /\bsomeone\s+special\b/i,
  /\bworks\s+for\s+anyone\b/i,
  /\ba\s+crowd[- ]pleaser\b/i,
];

function looksGenericFiller(why: string): boolean {
  const trimmed = why.trim();
  if (trimmed.length < 28) return true;
  return GENERIC_WHY_PATTERNS.some((pattern) => pattern.test(trimmed));
}

export type AngleBrief = {
  likes?: string[];
  freeformHints?: string[];
};

/**
 * Taste / angle labels to cover across a multi-like request.
 * Prefers parsed likes; falls back to freeform hints.
 */
export function anglesFromQuery(
  parsed: ParsedGiftQuery,
  brief?: AngleBrief,
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const candidates = [
    ...parsed.likes,
    ...(brief?.likes || []),
    ...(brief?.freeformHints || []),
  ];
  for (const raw of candidates) {
    const label = raw.trim();
    if (!label || label.length > 48) continue;
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(label);
    if (out.length >= 8) break;
  }
  return out;
}

/** Minimum distinct tastes before Option C multi-pass generation is worth it. */
export const MIN_ANGLES_FOR_MULTI_PASS = 2;

/** Cap parallel Grok calls so rich queries stay bounded on latency/cost. */
export const MAX_MULTI_PASS_ANGLES = 4;

/**
 * Compact angle list for multi-pass generation (Option C).
 * Prefers longer freeform phrases (e.g. "European fashion") over fragmented
 * tokens ("european", "fashion"). Returns [] when there aren't enough distinct
 * angles — callers should keep the single-call path.
 */
export function selectMultiPassAngles(
  parsed: ParsedGiftQuery,
  brief?: AngleBrief,
  maxAngles: number = MAX_MULTI_PASS_ANGLES,
): string[] {
  const seen = new Set<string>();
  const candidates: string[] = [];
  // Freeform phrases first — they tend to be richer than keyword likes.
  for (const raw of [
    ...(brief?.freeformHints || []),
    ...(brief?.likes || []),
    ...parsed.likes,
  ]) {
    const label = raw.trim();
    if (!label || label.length > 48) continue;
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    candidates.push(label);
  }

  // Longest first so multi-word tastes win over their component tokens.
  candidates.sort((a, b) => b.length - a.length || a.localeCompare(b));

  const selected: string[] = [];
  for (const label of candidates) {
    if (selected.length >= maxAngles) break;
    const key = label.toLowerCase();
    const tokens = key.split(/\s+/).filter(Boolean);
    const covered = selected.some((existing) => {
      const sk = existing.toLowerCase();
      if (sk === key) return true;
      if (sk.includes(key)) return true;
      // Single-token already covered by a longer selected phrase.
      if (tokens.length === 1 && sk.split(/\s+/).includes(tokens[0])) return true;
      return false;
    });
    if (covered) continue;
    selected.push(label);
  }

  return selected.length >= MIN_ANGLES_FOR_MULTI_PASS
    ? selected.slice(0, maxAngles)
    : [];
}

/** First meaningful token(s) of a product name as a soft brand key. */
export function extractBrandKey(name: string): string {
  const tokens = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 1 && !BRAND_STOP.has(t));
  if (!tokens.length) return "";
  // Keep "Loro Piana" / "Aesop" style — two tokens when both look like brand words.
  if (tokens.length >= 2 && tokens[0].length >= 3 && tokens[1].length >= 4) {
    return `${tokens[0]} ${tokens[1]}`;
  }
  return tokens[0];
}

function titleTokenSet(name: string): Set<string> {
  return new Set(
    tokenizeSimilarity(normalizeGiftTitle(name)).filter(
      (t) => !COLOR_SIZE_FILLER.has(t),
    ),
  );
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let overlap = 0;
  for (const t of a) {
    if (b.has(t)) overlap += 1;
  }
  return overlap / (a.size + b.size - overlap);
}

/** Material / vibe tags — not distinct product types for near-dupe collapse. */
const MATERIAL_TYPE_KEYS = new Set(["cashmere", "china"]);

/**
 * Product-type key for diversity / near-dupe checks.
 * Prefers garment/item nouns in the title (wrap ≠ sweater ≠ scarf) over
 * material tags like "cashmere" that would incorrectly collapse a whole lane.
 */
function productTypeKey(idea: GiftResultIdea): string {
  const title = normalizeGiftTitle(idea.name);
  const garment = title.match(
    /\b(wraps?|scarves|scarfs?|sweaters?|hoodies?|cardigans?|coats?|jackets?|totes?|bags?|handbags?|purses?|plates?|teaware|tea\s*sets?|perfumes?|serums?|moisturizers?|headphones?|earbuds?|watches?|necklaces?|earrings?|bracelets?|rings?|sneakers?|shoes?|boots?)\b/,
  );
  if (garment?.[1]) {
    const raw = garment[1].toLowerCase();
    if (raw.startsWith("scar")) return "scarf";
    if (raw.startsWith("tote")) return "tote";
    if (raw === "tea sets" || raw === "tea set") return "tea-set";
    return raw.replace(/s$/, "") || raw;
  }

  const inferred = inferProductType({
    name: idea.name,
    category: idea.category,
    whyItFits: idea.whyItFits,
  });
  if (inferred && !MATERIAL_TYPE_KEYS.has(inferred)) return inferred;

  return (
    normalizeGiftTitle(idea.category || "").split(" ")[0] ||
    "other"
  );
}

/**
 * Resolve which taste angle an idea primarily serves.
 * Prefers the model-supplied primaryAngle when it matches a known angle;
 * otherwise infers from name / why / category text.
 */
export function resolveIdeaAngle(
  idea: GiftResultIdea,
  angles: string[],
): string | null {
  if (!angles.length) return idea.primaryAngle?.trim() || null;

  const supplied = (idea.primaryAngle || "").trim().toLowerCase();
  if (supplied) {
    const exact = angles.find((a) => a.toLowerCase() === supplied);
    if (exact) return exact;
    const partial = angles.find(
      (a) =>
        supplied.includes(a.toLowerCase()) || a.toLowerCase().includes(supplied),
    );
    if (partial) return partial;
  }

  const hay = [idea.name, idea.whyItFits, idea.category, idea.primaryAngle || ""]
    .join(" ")
    .toLowerCase();
  let best: string | null = null;
  let bestLen = 0;
  for (const angle of angles) {
    const key = angle.toLowerCase();
    if (hay.includes(key) && key.length > bestLen) {
      best = angle;
      bestLen = key.length;
    }
  }
  return best;
}

function areNearDuplicates(a: GiftResultIdea, b: GiftResultIdea): boolean {
  const titleA = normalizeGiftTitle(a.name);
  const titleB = normalizeGiftTitle(b.name);
  if (titleA && titleB && titleA === titleB) return true;

  const tokensA = titleTokenSet(a.name);
  const tokensB = titleTokenSet(b.name);
  if (jaccard(tokensA, tokensB) >= TITLE_NEAR_DUP_JACCARD) return true;

  const brandA = extractBrandKey(a.name);
  const brandB = extractBrandKey(b.name);
  if (brandA && brandB && brandA === brandB) {
    if (productTypeKey(a) === productTypeKey(b)) return true;
  }

  return false;
}

/**
 * Drop candidates that are near-duplicates of already-shown ideas
 * (used when expanding past the first result pool).
 */
export function filterNearDuplicatesOf(
  candidates: GiftResultIdea[],
  against: GiftResultIdea[],
): GiftResultIdea[] {
  if (!against.length) return candidates;
  return candidates.filter(
    (candidate) => !against.some((shown) => areNearDuplicates(candidate, shown)),
  );
}

/**
 * Soft near-duplicate collapse: prefer the higher-scoring idea when titles or
 * brand+type collide. Near-dupes move to the end rather than disappearing —
 * if unique coverage falls below a soft floor, promote deferred clones back
 * so the browseable pool is never wiped.
 */
export function collapseNearDuplicates(ideas: GiftResultIdea[]): GiftResultIdea[] {
  if (ideas.length <= 1) return ideas;

  const ranked = [...ideas].sort((a, b) => b.matchScore - a.matchScore);
  const kept: GiftResultIdea[] = [];
  const deferred: GiftResultIdea[] = [];

  for (const idea of ranked) {
    const dupOfKept = kept.some((other) => areNearDuplicates(idea, other));
    if (dupOfKept) {
      deferred.push(idea);
    } else {
      kept.push(idea);
    }
  }

  // Soft threshold: promote deferred near-dupes only when the unique set is thin.
  const promoted: GiftResultIdea[] = [];
  for (const idea of deferred) {
    if (kept.length + promoted.length >= MIN_UNIQUE_BEFORE_DEFER) break;
    promoted.push(idea);
  }
  const stillDeferred = deferred.filter(
    (idea) => !promoted.some((p) => p.id === idea.id),
  );

  return [...kept, ...promoted, ...stillDeferred];
}

function demotionPenalty(idea: GiftResultIdea): number {
  let penalty = 0;
  if (looksGenericFiller(idea.whyItFits)) penalty += 12;
  const name = idea.name.toLowerCase();
  if (/\bgift\s+(basket|set|box)\b/i.test(name)) penalty += 4;
  if (/\bperfect\b|\banyone\b|\bgeneric\b/i.test(idea.whyItFits)) penalty += 6;
  return penalty;
}

function effectiveScore(idea: GiftResultIdea): number {
  return idea.matchScore - demotionPenalty(idea);
}

type ScoredIdea = GiftResultIdea & { _angle: string | null };

/**
 * Greedy first-page pick: cover underrepresented taste angles, then score,
 * while capping brand repeats. Remaining ideas follow in score order.
 * Never drops an idea for missing Buy/url/image.
 */
export function diversifyIdeaOrder(
  ideas: GiftResultIdea[],
  angles: string[],
  firstPageSize: number = PAGE_SIZE,
): GiftResultIdea[] {
  if (ideas.length <= 1) return ideas;

  const scored: ScoredIdea[] = ideas.map((idea) => {
    const angle = resolveIdeaAngle(idea, angles);
    return {
      ...idea,
      primaryAngle: angle || idea.primaryAngle,
      _angle: angle,
    };
  });

  const remaining = [...scored].sort(
    (a, b) => effectiveScore(b) - effectiveScore(a),
  );
  const firstPage: ScoredIdea[] = [];
  const covered = new Set<string>();
  const brandCounts = new Map<string, number>();

  const currentBrandCount = (idea: ScoredIdea) =>
    brandCounts.get(extractBrandKey(idea.name)) || 0;

  const take = (index: number) => {
    const [idea] = remaining.splice(index, 1);
    firstPage.push(idea);
    if (idea._angle) covered.add(idea._angle.toLowerCase());
    const brand = extractBrandKey(idea.name);
    if (brand) brandCounts.set(brand, (brandCounts.get(brand) || 0) + 1);
  };

  // Pass 1: cover each listed angle at least once on the first page.
  for (const angle of angles) {
    if (firstPage.length >= firstPageSize) break;
    const key = angle.toLowerCase();
    if (covered.has(key)) continue;
    const idx = remaining.findIndex((idea) => {
      if (idea._angle?.toLowerCase() !== key) return false;
      const brand = extractBrandKey(idea.name);
      return !brand || currentBrandCount(idea) < MAX_BRAND_ON_FIRST_PAGE;
    });
    if (idx >= 0) take(idx);
  }

  // Pass 2: fill remaining first-page slots with score + brand/type diversity.
  while (firstPage.length < firstPageSize && remaining.length) {
    let bestIdx = -1;
    let bestValue = -Infinity;
    for (let i = 0; i < remaining.length; i += 1) {
      const idea = remaining[i];
      const brand = extractBrandKey(idea.name);
      if (brand && currentBrandCount(idea) >= MAX_BRAND_ON_FIRST_PAGE) continue;

      let value = effectiveScore(idea);
      const type = productTypeKey(idea);
      if (!firstPage.some((picked) => productTypeKey(picked) === type)) {
        value += 8;
      }
      if (idea._angle && !covered.has(idea._angle.toLowerCase())) {
        value += 14;
      }
      if (value > bestValue) {
        bestValue = value;
        bestIdx = i;
      }
    }

    // If every remaining idea hits the brand cap, relax the cap.
    if (bestIdx < 0) {
      take(0);
      continue;
    }
    take(bestIdx);
  }

  const rest = remaining.sort(
    (a, b) => effectiveScore(b) - effectiveScore(a),
  );

  return [...firstPage, ...rest].map(({ _angle: _ignored, ...idea }) => idea);
}

/**
 * Post-generation diversity pass (Option B lite):
 * 1) soft near-duplicate collapse
 * 2) first-page re-rank for taste coverage + brand/type diversity
 * 3) demote generic fillers via effective score
 */
export function applyDiversityRanking(
  ideas: GiftResultIdea[],
  parsed: ParsedGiftQuery,
  brief?: AngleBrief,
): GiftResultIdea[] {
  if (!ideas.length) return ideas;
  const angles = anglesFromQuery(parsed, brief);
  const collapsed = collapseNearDuplicates(ideas);
  return diversifyIdeaOrder(collapsed, angles, PAGE_SIZE);
}
