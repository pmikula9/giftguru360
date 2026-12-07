import { applyDiversityRanking } from "./diversity";
import {
  applyStrongDislikeSoftFilter,
  feedbackScoreBoost,
} from "./feedback-signals";
import type { GiftResultIdea, ParsedGiftQuery, TasteMemorySignal } from "./types";

/** Bland marketing phrases that do not prove the idea fits *this* person. */
const GENERIC_WHY_PATTERNS: RegExp[] = [
  /\bthoughtful(?:\s+gift|\s+pick|\s+match)?\b/i,
  /\bperfect(?:\s+gift|\s+for\s+anyone|\s+present)?\b/i,
  /\bgreat\s+gift\b/i,
  /\bideal\s+(?:gift|present|pick)\b/i,
  /\bthey(?:'|’)?ll\s+love\s+it\b/i,
  /\bsomeone\s+special\b/i,
  /\bany\s+(?:mom|dad|friend|person)\b/i,
  /\bworks\s+for\s+anyone\b/i,
  /\ba\s+crowd[- ]pleaser\b/i,
];

const ANCHOR_STOP = new Set([
  "a",
  "an",
  "the",
  "and",
  "or",
  "for",
  "with",
  "from",
  "that",
  "this",
  "their",
  "your",
  "gift",
  "gifts",
  "idea",
  "ideas",
  "under",
  "over",
  "about",
  "likes",
  "loves",
  "into",
]);

/** Concrete details the model / fallback should echo in copy and ranking. */
export type PersonalizationBrief = {
  recipient?: string;
  occasion?: string;
  budgetMax?: number;
  likes: string[];
  avoidances: string[];
  /** Short phrases the shopper typed that look like tastes or constraints. */
  freeformHints: string[];
  /** Flat list of anchors that good why-copy should touch. */
  mustCite: string[];
};

function uniqueStrings(values: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    const key = value.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(value.trim());
  }
  return out;
}

function extractAvoidances(raw: string): string[] {
  const match = raw.match(
    /(?:avoid|not into|doesn'?t like|hate[sd]?|allergic to|no more)\s+(.+?)(?:\.|$)/i,
  );
  if (!match?.[1]) return [];
  return match[1]
    .split(/,| and |&|\//)
    .map((part) => part.trim().toLowerCase().replace(/[^a-z0-9\s-]/g, "").trim())
    .filter((part) => part.length > 2 && part.length < 40)
    .slice(0, 4);
}

function extractFreeformHints(raw: string): string[] {
  const clause = raw.match(
    /(?:who\s+)?(?:likes?|loves?|into|enjoys?|interested in|fan of|prefers?)\s+(.+?)(?=\s*[.!]|\s+[—–-]\s*|\s+(?:avoid|but avoid|not into|doesn'?t like|under|budget)\b|$)/i,
  );
  if (!clause?.[1]) return [];
  return clause[1]
    .split(/,| and |&|\//)
    .map((part) => part.trim().replace(/[^a-zA-Z0-9\s-]/g, "").trim())
    .filter((part) => part.length > 2 && part.length < 48)
    .filter((part) => !/\bavoid\b/i.test(part))
    .slice(0, 6);
}

/**
 * Build a compact brief from the parsed query so prompts and copy can
 * cite the same concrete details (person, occasion, budget, tastes).
 */
export function buildPersonalizationBrief(
  parsed: ParsedGiftQuery,
): PersonalizationBrief {
  const avoidances = uniqueStrings([
    ...extractAvoidances(parsed.raw),
    ...(parsed.avoidances || []),
  ]);
  const freeformHints = uniqueStrings([
    ...parsed.likes,
    ...extractFreeformHints(parsed.raw),
  ]);
  const mustCite = uniqueStrings([
    ...(parsed.recipient ? [`your ${parsed.recipient}`] : []),
    ...(parsed.occasion ? [parsed.occasion] : []),
    ...(parsed.budgetMax != null ? [`under $${parsed.budgetMax}`] : []),
    ...freeformHints.slice(0, 6),
    ...avoidances.map((a) => `avoid ${a}`),
  ]);

  return {
    recipient: parsed.recipient,
    occasion: parsed.occasion,
    budgetMax: parsed.budgetMax,
    likes: [...parsed.likes],
    avoidances,
    freeformHints,
    mustCite,
  };
}

export function formatBriefForPrompt(brief: PersonalizationBrief): string {
  return [
    "Personalization brief (cite these in every idea's whyItFits when present):",
    JSON.stringify(brief, null, 0),
    "Rules: weave at least two concrete anchors from mustCite into each whyItFits.",
    "Do not use one-size-fits-all gifts when likes/tastes are listed — prefer products that clearly match those tastes.",
    "If avoidances are listed, never suggest those categories.",
  ].join("\n");
}

export function looksGenericWhy(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length < 28) return true;
  return GENERIC_WHY_PATTERNS.some((pattern) => pattern.test(trimmed));
}

function textMentionsAnchor(text: string, anchor: string): boolean {
  const lower = text.toLowerCase();
  const a = anchor.toLowerCase();
  if (lower.includes(a)) return true;
  // "your wife" / "wife", "under $900" / "900"
  const tokens = a
    .split(/[^a-z0-9$]+/)
    .filter((t) => t.length > 2 && !ANCHOR_STOP.has(t));
  if (!tokens.length) return false;
  return tokens.every((t) => lower.includes(t.replace(/^\$/, "")));
}

export function whyMentionsQueryDetails(
  why: string,
  brief: PersonalizationBrief,
): boolean {
  if (!brief.mustCite.length) return true;
  const hits = brief.mustCite.filter((anchor) => textMentionsAnchor(why, anchor));
  // Prefer at least two anchors when the query is rich; one when thin.
  const need = brief.mustCite.length >= 3 ? 2 : 1;
  return hits.length >= need;
}

/**
 * Rewrite / reinforce why-copy so it clearly ties back to this shopper's input.
 * Keeps any strong AI sentence that already cites details; otherwise rebuilds.
 */
export function personalizeWhyItFits(
  why: string,
  parsed: ParsedGiftQuery,
  options?: { productName?: string; category?: string },
): string {
  const brief = buildPersonalizationBrief(parsed);
  const cleaned = (why || "").trim().replace(/\s+/g, " ");
  const who = brief.recipient ? `your ${brief.recipient}` : "them";
  const product = options?.productName?.trim();

  if (
    cleaned &&
    !looksGenericWhy(cleaned) &&
    whyMentionsQueryDetails(cleaned, brief)
  ) {
    return cleaned.slice(0, 420);
  }

  const parts: string[] = [];

  if (brief.likes.length || brief.freeformHints.length) {
    const tastes = uniqueStrings([
      ...brief.likes,
      ...brief.freeformHints,
    ]).slice(0, 3);
    parts.push(
      product
        ? `${product} lines up with ${who}'s taste for ${tastes.join(", ")}`
        : `Chosen for ${who}'s taste for ${tastes.join(", ")}`,
    );
  } else if (brief.recipient && brief.occasion) {
    parts.push(
      product
        ? `${product} is a concrete ${brief.occasion} pick for ${who}`
        : `A concrete ${brief.occasion} pick for ${who}`,
    );
  } else if (brief.recipient) {
    parts.push(
      product
        ? `${product} is aimed at ${who}, not a generic shelf filler`
        : `Aimed at ${who}, not a generic shelf filler`,
    );
  } else if (product) {
    parts.push(`${product} fits the details you shared`);
  }

  if (brief.occasion && !parts.some((p) => p.toLowerCase().includes(brief.occasion!))) {
    parts.push(`timed for ${brief.occasion}`);
  }

  if (brief.budgetMax != null) {
    parts.push(`stays under $${brief.budgetMax}`);
  }

  if (brief.avoidances.length) {
    parts.push(`steers clear of ${brief.avoidances.slice(0, 2).join(" / ")}`);
  }

  // Keep a short non-generic fragment from the original when it adds product color.
  if (cleaned && !looksGenericWhy(cleaned)) {
    const fragment = cleaned
      .replace(/\b(a thoughtful pick|speaks to their love of)[^.]*\.?/gi, "")
      .trim();
    if (fragment.length > 24 && fragment.length < 180) {
      parts.push(fragment.replace(/\.$/, ""));
    }
  } else if (options?.category) {
    parts.push(`${options.category.toLowerCase()} that matches what you described`);
  }

  const sentence = parts.filter(Boolean).join(" — ").replace(/\s+/g, " ").trim();
  if (!sentence) {
    return cleaned || "Matches the details you shared for this person.";
  }
  return `${sentence}.`.replace(/\.\.+$/, ".").slice(0, 420);
}

/** Soft ranking boost when an idea's text/tags echo the shopper's specifics. */
export function specificityBoost(
  idea: Pick<GiftResultIdea, "name" | "whyItFits" | "category">,
  parsed: ParsedGiftQuery,
  tags: string[] = [],
): number {
  const brief = buildPersonalizationBrief(parsed);
  const haystack = [idea.name, idea.whyItFits, idea.category, ...tags]
    .join(" ")
    .toLowerCase();
  let boost = 0;

  for (const like of brief.likes) {
    if (haystack.includes(like.toLowerCase())) boost += 14;
  }
  for (const hint of brief.freeformHints) {
    if (haystack.includes(hint.toLowerCase())) boost += 6;
  }
  if (brief.recipient && haystack.includes(brief.recipient.toLowerCase())) {
    boost += 4;
  }
  if (brief.occasion && haystack.includes(brief.occasion.toLowerCase())) {
    boost += 4;
  }
  for (const avoid of brief.avoidances) {
    if (haystack.includes(avoid.toLowerCase())) boost -= 20;
  }
  if (looksGenericWhy(idea.whyItFits)) boost -= 8;
  if (whyMentionsQueryDetails(idea.whyItFits, brief)) boost += 10;

  return boost;
}

/**
 * Apply personalized why-copy, specificity scoring, thumbs memory boosts,
 * then soft diversity ranking (near-dupe collapse + first-page taste/brand coverage).
 */
export function shapeIdeasForQuery(
  ideas: GiftResultIdea[],
  parsed: ParsedGiftQuery,
  options?: { tasteMemory?: TasteMemorySignal[]; forSimilar?: boolean },
): GiftResultIdea[] {
  const brief = buildPersonalizationBrief(parsed);
  const tasteMemory = options?.tasteMemory ?? [];
  const personalized = ideas
    .map((idea) => {
      const whyItFits = personalizeWhyItFits(idea.whyItFits, parsed, {
        productName: idea.name,
        category: idea.category,
      });
      const matchScore = Math.max(
        0,
        Math.min(
          100,
          Math.round(
            idea.matchScore +
              specificityBoost({ ...idea, whyItFits }, parsed) +
              feedbackScoreBoost({ ...idea, whyItFits }, tasteMemory),
          ),
        ),
      );
      return { ...idea, whyItFits, matchScore };
    })
    .sort((a, b) => b.matchScore - a.matchScore);

  const ranked = applyDiversityRanking(personalized, parsed, brief);
  return applyStrongDislikeSoftFilter(ranked, tasteMemory, {
    forSimilar: options?.forSimilar === true,
  });
}
