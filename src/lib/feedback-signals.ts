import { normalizeGiftTitle, tokenizeSimilarity } from "./similar";
import type { GiftResultIdea, TasteMemorySignal } from "./types";

export type { TasteMemorySignal };

export type FeedbackVote = "up" | "down";

export type FeedbackIdeaInput = {
  id?: string;
  name: string;
  category?: string;
  primaryAngle?: string | null;
  whyItFits?: string;
};

function trimField(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, max);
}

export function feedbackTitleKey(title: string): string {
  return normalizeGiftTitle(title).slice(0, 160);
}

/** Best-effort brand from a gift title (first 1–2 tokens before a product noun). */
export function extractBrandHint(title: string): string {
  const cleaned = title.trim().replace(/\s+/g, " ");
  if (!cleaned) return "";
  const leading = cleaned.match(
    /^([A-Z][A-Za-z0-9&'.-]*(?:\s+[A-Z][A-Za-z0-9&'.-]*){0,2})/,
  );
  if (leading?.[1] && leading[1].length >= 2 && leading[1].length <= 40) {
    return leading[1].trim();
  }
  return cleaned.split(/\s+/)[0]?.slice(0, 40) || "";
}

export function signalFromIdea(
  idea: FeedbackIdeaInput,
  vote: FeedbackVote,
): TasteMemorySignal {
  const title = trimField(idea.name, 200);
  return {
    vote,
    title,
    brand: extractBrandHint(title),
    category: trimField(idea.category ?? "", 80),
    primaryAngle: trimField(idea.primaryAngle ?? "", 80),
    whySnippet: trimField(idea.whyItFits ?? "", 220),
    sourceGiftId: trimField(idea.id ?? "", 120) || null,
    titleKey: feedbackTitleKey(title),
  };
}

export function normalizeSessionSignals(raw: unknown): TasteMemorySignal[] {
  if (!Array.isArray(raw)) return [];
  const out: TasteMemorySignal[] = [];
  for (const item of raw.slice(0, 40)) {
    if (!item || typeof item !== "object") continue;
    const body = item as Record<string, unknown>;
    const vote = body.vote === "up" || body.vote === "down" ? body.vote : null;
    const title = typeof body.title === "string" ? body.title.trim() : "";
    if (!vote || !title) continue;
    out.push({
      vote,
      title: title.slice(0, 200),
      brand:
        typeof body.brand === "string"
          ? body.brand.trim().slice(0, 80)
          : extractBrandHint(title),
      category:
        typeof body.category === "string" ? body.category.trim().slice(0, 80) : "",
      primaryAngle:
        typeof body.primaryAngle === "string"
          ? body.primaryAngle.trim().slice(0, 80)
          : "",
      whySnippet:
        typeof body.whySnippet === "string"
          ? body.whySnippet.trim().slice(0, 220)
          : "",
      sourceGiftId:
        typeof body.sourceGiftId === "string"
          ? body.sourceGiftId.trim().slice(0, 120)
          : null,
      titleKey: feedbackTitleKey(title),
    });
  }
  return out;
}

export function mergeTasteSignals(
  persisted: TasteMemorySignal[],
  session: TasteMemorySignal[],
): TasteMemorySignal[] {
  const byKey = new Map<string, TasteMemorySignal>();
  for (const signal of [...persisted, ...session]) {
    const key = (signal.titleKey || feedbackTitleKey(signal.title)).toLowerCase();
    if (!key) continue;
    byKey.set(key, signal);
  }
  return Array.from(byKey.values()).slice(0, 40);
}

function jaccard(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0;
  const setB = new Set(b);
  let inter = 0;
  for (const t of a) if (setB.has(t)) inter += 1;
  const union = new Set([...a, ...b]).size;
  return union ? inter / union : 0;
}

function ideaHaystack(
  idea: Pick<GiftResultIdea, "name" | "whyItFits" | "category" | "primaryAngle">,
): string {
  return [idea.name, idea.whyItFits, idea.category, idea.primaryAngle || ""]
    .join(" ")
    .toLowerCase();
}

/**
 * Light ranking boosts/penalties from thumbs memory.
 * Likes steer toward similar brands/categories/angles; dislikes push similar away.
 */
export function feedbackScoreBoost(
  idea: Pick<GiftResultIdea, "name" | "whyItFits" | "category" | "primaryAngle">,
  signals: TasteMemorySignal[],
): number {
  if (!signals.length) return 0;
  const haystack = ideaHaystack(idea);
  const ideaTokens = tokenizeSimilarity(idea.name);
  let boost = 0;

  for (const signal of signals) {
    const titleTokens = tokenizeSimilarity(signal.title);
    const titleOverlap = jaccard(ideaTokens, titleTokens);
    const brandHit =
      signal.brand &&
      haystack.includes(signal.brand.toLowerCase()) &&
      signal.brand.length >= 2;
    const categoryHit =
      signal.category &&
      idea.category &&
      idea.category.toLowerCase() === signal.category.toLowerCase();
    const angleHit =
      signal.primaryAngle &&
      ((idea.primaryAngle || "").toLowerCase() === signal.primaryAngle.toLowerCase() ||
        haystack.includes(signal.primaryAngle.toLowerCase()));

    if (signal.vote === "up") {
      if (titleOverlap >= 0.55) boost += 10;
      else if (titleOverlap >= 0.35) boost += 5;
      if (brandHit) boost += 8;
      if (categoryHit) boost += 4;
      if (angleHit) boost += 6;
    } else {
      if (titleOverlap >= 0.55) boost -= 18;
      else if (titleOverlap >= 0.35) boost -= 10;
      if (brandHit && categoryHit) boost -= 14;
      else if (brandHit) boost -= 8;
      if (angleHit && titleOverlap >= 0.25) boost -= 6;
    }
  }

  return Math.max(-35, Math.min(25, boost));
}

/**
 * Soft-filter strong dislike near-clones (especially for Find similar).
 * Never empties the pool — demotes or drops only when enough alternatives remain.
 */
export function applyStrongDislikeSoftFilter(
  ideas: GiftResultIdea[],
  signals: TasteMemorySignal[],
  options?: { forSimilar?: boolean },
): GiftResultIdea[] {
  const dislikes = signals.filter((s) => s.vote === "down");
  if (!dislikes.length || ideas.length < 4) return ideas;

  const forSimilar = options?.forSimilar === true;
  const kept: GiftResultIdea[] = [];
  const deferred: GiftResultIdea[] = [];

  for (const idea of ideas) {
    const tokens = tokenizeSimilarity(idea.name);
    let strong = false;
    for (const dislike of dislikes) {
      const overlap = jaccard(tokens, tokenizeSimilarity(dislike.title));
      const sameBrandCat =
        Boolean(dislike.brand) &&
        idea.name.toLowerCase().includes(dislike.brand.toLowerCase()) &&
        Boolean(dislike.category) &&
        idea.category.toLowerCase() === dislike.category.toLowerCase();
      if (
        overlap >= (forSimilar ? 0.45 : 0.62) ||
        (forSimilar && sameBrandCat && overlap >= 0.28)
      ) {
        strong = true;
        break;
      }
    }
    if (strong) deferred.push(idea);
    else kept.push(idea);
  }

  const minKeep = forSimilar ? Math.min(6, ideas.length) : Math.min(8, ideas.length);
  if (kept.length >= minKeep) {
    return [...kept, ...deferred.slice(Math.max(0, deferred.length - 2))];
  }
  return [...kept, ...deferred];
}

/** Prompt block for Grok: likes as steer-toward, dislikes as avoid-similar. */
export function formatTasteMemoryForPrompt(
  signals: TasteMemorySignal[],
  options?: { forSimilar?: boolean },
): string {
  if (!signals.length) return "";
  const likes = signals.filter((s) => s.vote === "up").slice(0, 12);
  const dislikes = signals.filter((s) => s.vote === "down").slice(0, 12);
  if (!likes.length && !dislikes.length) return "";

  const summarize = (list: TasteMemorySignal[]) =>
    list.map((s) => ({
      title: s.title,
      brand: s.brand || undefined,
      category: s.category || undefined,
      angle: s.primaryAngle || undefined,
      note: s.whySnippet ? s.whySnippet.slice(0, 120) : undefined,
    }));

  const lines = [
    "TASTE MEMORY (thumbs feedback from earlier gift ideas for this person):",
    likes.length
      ? `LIKES — steer toward similar brands, categories, materials, and angles (positive examples): ${JSON.stringify(summarize(likes))}`
      : "LIKES — (none yet).",
    dislikes.length
      ? `DISLIKES — avoid near-duplicates and strongly similar items (same brand+type, title rewordings, same angle clones): ${JSON.stringify(summarize(dislikes))}`
      : "DISLIKES — (none yet).",
    "Do not ignore this memory: weave likes into new ideas; treat dislikes as hard avoid-similar constraints when reasonable.",
  ];

  if (options?.forSimilar && dislikes.length) {
    lines.push(
      "FIND SIMILAR + DISLIKES: stay in the seed’s genre, but do not return near-clones of strongly disliked items in that lane when other good alternatives exist.",
    );
  }

  return lines.join("\n");
}

export function votesByTitleKey(
  signals: TasteMemorySignal[],
): Record<string, FeedbackVote> {
  const out: Record<string, FeedbackVote> = {};
  for (const signal of signals) {
    const key = signal.titleKey || feedbackTitleKey(signal.title);
    if (key) out[key] = signal.vote;
  }
  return out;
}

/**
 * Re-score an already-shaped idea list with thumbs memory only
 * (used on the sample/fallback path that already personalized).
 */
export function applyTasteMemoryRanking(
  ideas: GiftResultIdea[],
  signals: TasteMemorySignal[],
  options?: { forSimilar?: boolean },
): GiftResultIdea[] {
  if (!signals.length) return ideas;
  const rescored = ideas
    .map((idea) => ({
      ...idea,
      matchScore: Math.max(
        0,
        Math.min(100, Math.round(idea.matchScore + feedbackScoreBoost(idea, signals))),
      ),
    }))
    .sort((a, b) => b.matchScore - a.matchScore);
  return applyStrongDislikeSoftFilter(rescored, signals, options);
}
