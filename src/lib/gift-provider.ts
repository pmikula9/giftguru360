import {
  anglesFromQuery,
  filterNearDuplicatesOf,
  selectMultiPassAngles,
} from "./diversity";
import { mapIdeasWithReliableBuyLinks, type AiIdeaInput } from "./enrich-buy-links";
import {
  sanitizeExcludeIdeas,
  sanitizeTitleList,
  titleMatchesAny,
} from "./expand-ideas";
import { matchSampleCatalog, matchSimilarSampleCatalog } from "./match-gifts";
import { EXPAND_BATCH_SIZE, PAGE_SIZE, RESULT_POOL_SIZE } from "./pagination";
import { parseGiftQuery } from "./parse-query";
import {
  applyTasteMemoryRanking,
  formatTasteMemoryForPrompt,
} from "./feedback-signals";
import {
  buildPersonalizationBrief,
  formatBriefForPrompt,
  shapeIdeasForQuery,
  type PersonalizationBrief,
} from "./personalize";
import { searchShopProducts } from "./search-products";
import {
  buildSimilarSeedBrief,
  filterOutSeedMatches,
  filterToSameGenre,
  isSameGiftIdentity,
  normalizeGiftTitle,
  resolveGenreSignature,
} from "./similar";
import {
  ambiguousTasteQuestions,
  buildClarifyingQuestions,
  clarificationNote,
  isQuerySpecificEnough,
} from "./specificity";
import type {
  GiftResultIdea,
  GiftSearchOptions,
  GiftSearchProvider,
  GiftSearchResult,
  ParsedGiftQuery,
  SimilarGiftSeed,
  TasteMemorySignal,
} from "./types";
import { verifyFirstPageProducts } from "./verify-products";

/**
 * Pluggable gift search.
 *
 * Prefer Grok (xAI) when GIFTGURU_AI_API_KEY is set. Primary results are
 * search-first: Grok Responses + web_search keeps only source∩PDP Buy links,
 * then invent fills remaining slots with concrete no-Buy ideas when needed.
 * Clarifying questions, taste memory, Find similar (same genre), and expand
 * stay in place. The starter catalog is NEVER the silent primary path.
 *
 * Ideas always stay even when Buy/PDP or image is missing; Buy hides only
 * when there is no validated PDP (never search URLs). Photos are nice-to-have.
 * Find similar seeds from title / whyItFits / category / price — skips
 * clarification. Expand invents another bounded batch.
 *
 * Override base URL / model with GIFTGURU_AI_BASE_URL and GIFTGURU_AI_MODEL.
 * Override reasoning depth with GIFTGURU_AI_REASONING_EFFORT (default: low).
 */

/**
 * Safety bound so a hung Grok socket becomes an honest failure instead of an
 * endless hang. With low reasoning effort, invent normally finishes in seconds;
 * keep headroom for multi-angle + transient slowdowns without waiting minutes.
 */
const GROK_CHAT_TIMEOUT_MS = 90_000;

/** Default low: grok-4.7 otherwise reasons at "high" and invent can take minutes. */
type ReasoningEffort = "low" | "medium" | "high" | "xhigh";

function resolveReasoningEffort(): ReasoningEffort {
  const raw = (process.env.GIFTGURU_AI_REASONING_EFFORT || "low")
    .trim()
    .toLowerCase();
  if (raw === "medium" || raw === "high" || raw === "xhigh" || raw === "low") {
    return raw;
  }
  return "low";
}

class GrokHttpError extends Error {
  status: number;
  constructor(status: number) {
    super(`Grok HTTP ${status}`);
    this.name = "GrokHttpError";
    this.status = status;
  }
}

type AiUnavailableReason = NonNullable<GiftSearchResult["unavailableReason"]>;

type AiAttempt =
  | { type: "ok"; result: GiftSearchResult }
  | { type: "fail"; reason: AiUnavailableReason };

function unavailableNote(reason: AiUnavailableReason): string {
  switch (reason) {
    case "missing_key":
      return "Personalized AI gift ideas aren’t connected right now. Retry in a moment, or optionally browse the small starter list (same for everyone — not tailored).";
    case "ai_timeout":
      return "Gift ideas took too long to invent. Retry for personalized picks — we won’t recycle the same starter catalog by default.";
    case "ai_empty":
      return "The AI helper didn’t return usable gift ideas. Retry for a fresh personalized list — we won’t fall back to the same starter catalog automatically.";
    case "ai_error":
    default:
      return "Personalized AI gift ideas aren’t available right now. Retry in a moment — we won’t show the same starter catalog as if it were your search.";
  }
}

function failReasonFromError(error: unknown): AiUnavailableReason {
  if (isAbortError(error)) return "ai_timeout";
  if (error instanceof GrokHttpError) {
    if (error.status === 401 || error.status === 403) return "missing_key";
    return "ai_error";
  }
  return "ai_error";
}

function parseAiPayload(content: string): AiPayload | null {
  const trimmed = content.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed) as AiPayload;
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1)) as AiPayload;
      } catch {
        return null;
      }
    }
    return null;
  }
}

function aiUnavailableResult(
  query: string,
  reason: AiUnavailableReason,
  extras?: Partial<GiftSearchResult>,
): GiftSearchResult {
  return {
    status: "unavailable",
    ideas: [],
    parsed: parseGiftQuery(query),
    provider: "ai",
    moreAvailable: false,
    unavailableReason: reason,
    note: unavailableNote(reason),
    ...extras,
  };
}

async function withFirstPageVerify(
  result: GiftSearchResult,
): Promise<GiftSearchResult> {
  if (result.status !== "results" || !result.ideas.length) return result;
  // Expand / Find similar stay invent-only (search-first is for primary results).
  if (result.expanded || result.similarTo) return result;
  try {
    const ideas = await verifyFirstPageProducts(result.ideas);
    return { ...result, ideas };
  } catch (error) {
    console.error("First-page PDP verify error", error);
    return result;
  }
}

/** Merge search PDPs first, then invent fill-ins; prefer unique titles/URLs. */
function mergeSearchAndInvent(
  searched: GiftResultIdea[],
  invented: GiftResultIdea[],
  poolSize: number = RESULT_POOL_SIZE,
): GiftResultIdea[] {
  const out: GiftResultIdea[] = [];
  const seenTitles = new Set<string>();
  const seenUrls = new Set<string>();

  const push = (idea: GiftResultIdea) => {
    if (out.length >= poolSize) return;
    const titleKey = normalizeGiftTitle(idea.name);
    if (titleKey && seenTitles.has(titleKey)) return;
    if (idea.url) {
      const urlNorm = idea.url.split("?")[0].toLowerCase();
      if (seenUrls.has(urlNorm)) return;
      seenUrls.add(urlNorm);
    }
    if (titleKey) seenTitles.add(titleKey);
    // Ensure invent fill-ins don't collide with web-* ids.
    let id = idea.id;
    if (out.some((existing) => existing.id === id)) {
      id = `idea-${out.length}-${titleKey.slice(0, 24) || out.length}`;
    }
    out.push({ ...idea, id });
  };

  for (const idea of searched) push(idea);
  for (const idea of invented) push(idea);
  return out;
}

type AiPayload = {
  status?: string;
  clarifyingQuestions?: unknown;
  ideas?: AiIdeaInput[];
};

type GrokChatConfig = {
  apiKey: string;
  baseUrl: string;
  model: string;
  temperature: number;
  maxTokens: number;
  reasoningEffort: ReasoningEffort;
};

function normalizeQuestions(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((q): q is string => typeof q === "string")
    .map((q) => q.trim())
    .filter((q) => q.length > 8 && q.length < 220)
    .slice(0, 4);
}

function mapIdeas(
  ideas: AiIdeaInput[],
  poolSize: number = RESULT_POOL_SIZE,
): GiftSearchResult["ideas"] {
  return mapIdeasWithReliableBuyLinks(ideas, poolSize);
}

function normalizeExpandHints(options?: GiftSearchOptions): {
  excludeIdeas: Array<{ id?: string; name: string; url?: string | null }>;
  dislikedTitles: string[];
  likedTitles: string[];
} {
  return {
    excludeIdeas: sanitizeExcludeIdeas(options?.excludeIdeas),
    dislikedTitles: sanitizeTitleList(options?.dislikedTitles),
    likedTitles: sanitizeTitleList(options?.likedTitles),
  };
}

function filterExpandedIdeas(
  candidates: GiftResultIdea[],
  excludeIdeas: Array<{ id?: string; name: string; url?: string | null }>,
  dislikedTitles: string[],
): GiftResultIdea[] {
  const against: GiftResultIdea[] = excludeIdeas.map((item, index) => ({
    id: item.id || `shown-${index}`,
    name: item.name,
    whyItFits: "",
    priceApprox: 0,
    category: "",
    matchScore: 0,
    url: item.url ?? null,
    storeName: null,
    imageUrl: null,
  }));

  let next = filterNearDuplicatesOf(candidates, against);
  next = next.filter(
    (idea) =>
      !excludeIdeas.some((shown) =>
        isSameGiftIdentity(idea, {
          id: shown.id,
          name: shown.name,
          url: shown.url ?? undefined,
        }),
      ),
  );
  if (dislikedTitles.length) {
    next = next.filter((idea) => !titleMatchesAny(idea.name, dislikedTitles));
  }
  // Stable unique ids so appended pages don't collide with the first pool.
  const used = new Set(
    excludeIdeas
      .map((item) => item.id)
      .filter((id): id is string => typeof id === "string" && id.length > 0),
  );
  return next.map((idea, index) => {
    let id = idea.id?.trim() || `expand-${index}`;
    if (used.has(id)) id = `expand-${normalizeGiftTitle(idea.name).slice(0, 40) || index}`;
    used.add(id);
    return { ...idea, id };
  });
}

const BUY_LINK_RULES = [
  "Buy links are optional. Only include url when you know a real retailer product-detail page (PDP) for that exact product.",
  "Never invent, guess, or fabricate URLs. If unsure, omit url and storeName — the UI will hide Buy, but the idea card must still be returned.",
  "Never drop, skip, or withhold an idea because a product page is missing or weak — always keep the idea.",
  "Never use amazon.com/s?k=, etsy.com/search, nordstrom.com/sr, target.com/s?searchTerm=, google shopping, or any search/results URL.",
  "Do not map ideas onto a fixed catalog or reuse the same small set of SKUs across different shoppers.",
].join(" ");

/**
 * When there is no verified PDP, the card is the idea itself — copy must be
 * specific enough that a human can Google/find the gift without a Buy button.
 */
const NO_PDP_IDEA_RULES = [
  "NO-BUY IDEA CONTRACT (when you omit url):",
  "The title + whyItFits become the whole shoppable idea — write them as a clear, concrete findable description, not a vague vibe.",
  "name: include a real brand (or well-known maker) + specific product type (e.g. \"Loro Piana baby cashmere wrap\", not \"luxury cashmere gift\").",
  "whyItFits: 1–3 sentences that (a) name materials/finish/size or scent notes when relevant, (b) say what to search for if the exact SKU is hard to pin (brand + product type + key material), and (c) still cite why it fits THIS person from the request.",
  "Ban hollow no-link copy like \"a nice cashmere piece\", \"something from Europe\", or \"a thoughtful China-inspired gift\" — those leave the shopper stranded.",
  "Do not invent a fake Buy URL to compensate; stronger description is the correct substitute until a real PDP exists.",
].join(" ");

const IMAGE_RULES = [
  "Photos are optional and secondary to the idea itself (title, whyItFits, price).",
  "Only include imageUrl when you know a real HTTPS product photo URL for that exact item.",
  "If unsure, omit imageUrl — the UI shows a clean text-only card. Never invent image URLs.",
  "Never drop, skip, demote, or withhold an idea because a photo is missing or weak — always keep the idea.",
].join(" ");

const UNIQUENESS_RULES = [
  "Invent concrete, specific gift ideas from the shopper’s inputs only — there is no product catalog to pick from.",
  "Each search must feel unique: vary brands, materials, price bands, and product types based on THIS request’s details.",
  "Do not recycle a fixed shortlist of the same items across unrelated queries. Tailor every idea to the person described.",
  "Name real-sounding specific products (brand + item) when helpful; keep whyItFits tightly tied to the request.",
].join(" ");

const PERSONALIZATION_RULES = [
  "Personalization is mandatory when the request has specifics.",
  "Each whyItFits must explain why THIS product fits THIS person using concrete details from the request (recipient, occasion, budget, tastes, constraints) — not bland marketing.",
  'Ban vague lines like "thoughtful gift", "perfect for anyone", "great gift idea", "they\'ll love it", or "ideal present".',
  "When tastes are listed (cashmere, china, travel, etc.), every idea should clearly connect to at least one stated taste, or explain an adjacent fit — never ignore the tastes for a generic filler item.",
  "Respect budget ceilings and avoidances. Prefer varied categories only among ideas that still honor the brief.",
  "Set matchScore higher (85–100) for strong taste/budget/occasion alignment; lower (50–70) for looser fits.",
].join(" ");

const DIVERSITY_CONTRACT = [
  "DIVERSITY CONTRACT:",
  "When the request lists multiple tastes/likes, treat each as an \"angle.\"",
  "Across the full idea list, cover every listed angle at least twice when possible.",
  "In the first ~8 ideas, include at least one idea primarily for each listed angle.",
  "Do not return near-duplicates: same brand + same product type, or titles that only differ by color/size/adjective.",
  "Prefer distinct product types within an angle (wrap ≠ sweater ≠ scarf) before repeating a type.",
  'Add field "primaryAngle" on each idea: a short label copied from the shopper\'s tastes or a clear adjacent fit.',
].join(" ");

/** Ask the model to deliberate about fit before listing products. */
const DEEPER_THINKING_RULES = [
  "DEEPER THINKING:",
  "Before listing products, briefly reason (a short private sketch — not a long essay) about lifestyle cues, occasion, budget, and how tastes combine.",
  "Avoid luxury tropes and padding that ignore the brief (generic cashmere wraps, generic perfume, vague \"European\" fillers, interchangeable gift baskets).",
  "Each idea must name a specific product type, brand, and material or finish tied to the brief — not a vague category placeholder.",
  "Prefer gifts that show you thought about how this person actually lives and celebrates, not keyword-matched shelf fillers.",
].join(" ");

const IDEA_JSON_FIELDS =
  '{"id":"slug","name":"...","whyItFits":"...","priceApprox":123,"category":"...","matchScore":0-100,"primaryAngle":"taste-or-angle","imageUrl":"https://optional-photo-or-omit","url":"https://optional-pdp","storeName":"Optional Store"}';

function formatAnglesForPrompt(
  parsed: ParsedGiftQuery,
  brief: PersonalizationBrief,
): string {
  const angles = anglesFromQuery(parsed, brief);
  if (!angles.length) {
    return "Angles to cover: (none listed — still vary product types and brands; set primaryAngle to a short fit label when useful).";
  }
  return [
    `Angles to cover (from likes / freeform hints): ${JSON.stringify(angles)}`,
    "For each idea set primaryAngle to one of these (or a clearly labeled adjacent fit).",
    "Cover every listed angle in the first ~8 ideas when possible; avoid collapsing the whole list into one angle.",
  ].join("\n");
}

function normalizeSeed(raw: SimilarGiftSeed | undefined): SimilarGiftSeed | null {
  if (!raw || typeof raw.name !== "string") return null;
  const name = raw.name.trim();
  if (!name || name.length > 200) return null;
  return {
    id: typeof raw.id === "string" ? raw.id.slice(0, 120) : undefined,
    name,
    category:
      typeof raw.category === "string" ? raw.category.trim().slice(0, 80) : undefined,
    priceApprox:
      typeof raw.priceApprox === "number" && Number.isFinite(raw.priceApprox)
        ? Math.max(0, raw.priceApprox)
        : undefined,
    whyItFits:
      typeof raw.whyItFits === "string" ? raw.whyItFits.trim().slice(0, 600) : undefined,
    url: typeof raw.url === "string" ? raw.url.trim().slice(0, 500) : undefined,
  };
}

function resolveGrokConfig(
  apiKey: string,
  temperature: number,
  maxTokens: number,
): GrokChatConfig {
  const baseUrl = (process.env.GIFTGURU_AI_BASE_URL || "https://api.x.ai/v1").replace(
    /\/$/,
    "",
  );
  const model = process.env.GIFTGURU_AI_MODEL || "grok-4.7";
  return {
    apiKey,
    baseUrl,
    model,
    temperature,
    maxTokens,
    reasoningEffort: resolveReasoningEffort(),
  };
}

async function callGrokChatOnce(
  config: GrokChatConfig,
  system: string,
  user: string,
  timeoutMs: number = GROK_CHAT_TIMEOUT_MS,
): Promise<AiPayload | null> {
  const response = await fetch(`${config.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: config.model,
      temperature: config.temperature,
      max_tokens: config.maxTokens,
      // grok-4.7 defaults to high reasoning — that made invent take minutes and
      // surface as "Personalized ideas unavailable" on the published host.
      reasoning_effort: config.reasoningEffort,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!response.ok) {
    console.error("AI gift search failed", response.status);
    throw new GrokHttpError(response.status);
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content;
  if (!content) return null;

  return parseAiPayload(content);
}

async function callGrokChat(
  config: GrokChatConfig,
  system: string,
  user: string,
  timeoutMs: number = GROK_CHAT_TIMEOUT_MS,
): Promise<AiPayload | null> {
  try {
    return await callGrokChatOnce(config, system, user, timeoutMs);
  } catch (error) {
    // One retry on rate limit — common when multi-angle fires parallel calls.
    if (error instanceof GrokHttpError && error.status === 429) {
      await new Promise((resolve) => setTimeout(resolve, 1200));
      return await callGrokChatOnce(config, system, user, timeoutMs);
    }
    throw error;
  }
}

function isAbortError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const name = "name" in error ? String(error.name) : "";
  return name === "TimeoutError" || name === "AbortError";
}

function buildPrimarySystemPrompt(forceResults: boolean): string {
  return [
    "You invent personalized gift ideas for a real person described in the request. Specific beats generic — use every useful detail the shopper typed.",
    `Respond with JSON only in this shape: {"status":"results"|"needs_clarification","clarifyingQuestions":["..."],"ideas":[${IDEA_JSON_FIELDS}]}`,
    forceResults
      ? `The user asked to see gift ideas now. Set status to "results" and return ${RESULT_POOL_SIZE} concrete, varied ideas even if the request is thin (aim for a full browseable list — about ${RESULT_POOL_SIZE} items across categories and price points). Prefer gifts that still respect any details present; keep whyItFits honest about limited info and never invent fake tastes. Leave clarifyingQuestions empty.`
      : [
          'If the request is too generic to personalize (example: "gift for my mom" with little else), set status to "needs_clarification", return 2-4 short thoughtful clarifyingQuestions (interests/hobbies, budget, occasion/timing, style practical-vs-special, avoidances), and set ideas to []. Do not invent vague gift lists.',
          `If the request is specific enough (tastes/hobbies, budget, occasion, or a rich description of the person), set status to "results", leave clarifyingQuestions empty or omitted, and give about ${RESULT_POOL_SIZE} concrete gift ideas with approximate USD prices tightly tailored to that person. Cover a range of categories and price points only among ideas that still honor the brief; avoid near-duplicates and one-size-fits-all fillers.`,
        ].join(" "),
    DEEPER_THINKING_RULES,
    UNIQUENESS_RULES,
    PERSONALIZATION_RULES,
    DIVERSITY_CONTRACT,
    BUY_LINK_RULES,
    NO_PDP_IDEA_RULES,
    IMAGE_RULES,
  ].join("\n");
}

function buildSimilarSystemPrompt(similarTo: SimilarGiftSeed): string {
  return [
    "You find gift alternatives that are closely related to a selected idea.",
    `Respond with JSON only in this shape: {"status":"results","clarifyingQuestions":[],"ideas":[${IDEA_JSON_FIELDS}]}`,
    `Always set status to "results" and leave clarifyingQuestions empty. Return about ${RESULT_POOL_SIZE} concrete, varied alternatives.`,
    "SEEDING RULE: invent alternatives from the seed's title, whyItFits, category/genre, and price band. A Buy URL, image, or catalog id is NOT required — when those are missing, still return a full similar list from the idea text alone.",
    `HARD GENRE CONSTRAINT: every idea MUST stay in the same product genre/category as the seed (${similarTo.category || resolveGenreSignature(similarTo).category || "infer from seed name and whyItFits"}). Example: a skincare seed → only skincare/beauty-care products; never fashion, gadgets, jewelry, home decor, or other unrelated aisles.`,
    "If the seed is a specific product type (skincare, perfume, headphones, watch, coffee, wine, golf), keep that type — do not substitute a different type inside a broad aisle (perfume is not a stand-in for skincare).",
    "Within that genre, vary brand/material/finish/price band. Prefer neighboring options in the SAME lane over anything outside it.",
    "CRITICAL: Never return the exact same item. Exclude anything with the same product title/name (including trivial rewordings) or the same product identity/URL as the seed. Every idea must be a different product someone could buy instead.",
    "Do not return near-duplicates within the similar list: same brand + same product type, or titles that only differ by color/size/adjective.",
    "For each idea, whyItFits should briefly say how it relates to the seed (same genre) AND echo concrete details from the original shopper request when provided (person, occasion, tastes, budget).",
    "Set each idea's category to the seed's category (or the same genre label). Set primaryAngle to the seed's lane or a matching taste from the original request when useful.",
    DEEPER_THINKING_RULES,
    UNIQUENESS_RULES,
    PERSONALIZATION_RULES,
    BUY_LINK_RULES,
    NO_PDP_IDEA_RULES,
    IMAGE_RULES,
  ].join("\n");
}

function buildAngleSystemPrompt(angle: string, ideaCount: number): string {
  return [
    `You invent personalized gift ideas focused on ONE taste angle for a real person. Your focus angle is "${angle}".`,
    `Respond with JSON only in this shape: {"status":"results","clarifyingQuestions":[],"ideas":[${IDEA_JSON_FIELDS}]}`,
    `Always set status to "results" and leave clarifyingQuestions empty. Return about ${ideaCount} concrete gift ideas for this focus angle (not a full 30-item dump).`,
    `Every idea's primaryAngle must be "${angle}" or a clearly labeled adjacent fit under that angle.`,
    "Still respect the full person brief (recipient, occasion, budget, other tastes, avoidances) — do not ignore the rest of who they are while focusing this angle.",
    "Vary product types within this angle (wrap ≠ sweater ≠ scarf); ban near-duplicates of brand + type or title-only tweaks.",
    DEEPER_THINKING_RULES,
    UNIQUENESS_RULES,
    PERSONALIZATION_RULES,
    BUY_LINK_RULES,
    NO_PDP_IDEA_RULES,
    IMAGE_RULES,
  ].join("\n");
}

function appendTasteMemory(
  prompt: string,
  tasteMemory: TasteMemorySignal[] | undefined,
  options?: { forSimilar?: boolean },
): string {
  const block = formatTasteMemoryForPrompt(tasteMemory ?? [], options);
  return block ? `${prompt}\n${block}` : prompt;
}

function buildPrimaryUserPrompt(
  query: string,
  parsed: ParsedGiftQuery,
  brief: PersonalizationBrief,
  forceResults: boolean,
  tasteMemory?: TasteMemorySignal[],
): string {
  return appendTasteMemory(
    `Gift request: ${query}\nParsed hints: ${JSON.stringify(parsed)}\n${formatBriefForPrompt(
      brief,
    )}\n${formatAnglesForPrompt(parsed, brief)}\nLocal specificity hint: ${
      isQuerySpecificEnough(parsed) ? "likely_specific" : "likely_generic"
    }\nforceResults: ${forceResults}`,
    tasteMemory,
  );
}

function buildAngleUserPrompt(
  query: string,
  parsed: ParsedGiftQuery,
  brief: PersonalizationBrief,
  angle: string,
  allAngles: string[],
  ideaCount: number,
  tasteMemory?: TasteMemorySignal[],
): string {
  return appendTasteMemory(
    [
      `Gift request: ${query}`,
      `Parsed hints: ${JSON.stringify(parsed)}`,
      formatBriefForPrompt(brief),
      `FOCUS ANGLE for this pass: ${angle}`,
      `Other angles being covered in parallel (do not try to cover them here — stay on "${angle}"): ${JSON.stringify(
        allAngles.filter((a) => a.toLowerCase() !== angle.toLowerCase()),
      )}`,
      `Return about ${ideaCount} ideas. Set primaryAngle to "${angle}" (or a clear adjacent label under it).`,
      "Think first about how this angle shows up in their life alongside their other tastes, lifestyle, occasion, and budget — then invent concrete products (brand + type + material/finish).",
      "Avoid luxury tropes and padding; every idea should feel considered for THIS person.",
    ].join("\n"),
    tasteMemory,
  );
}

function buildExpandSystemPrompt(batchSize: number): string {
  return [
    "You invent MORE personalized gift ideas for a shopper who already browsed a first batch and asked for additional ideas.",
    `Respond with JSON only in this shape: {"status":"results","clarifyingQuestions":[],"ideas":[${IDEA_JSON_FIELDS}]}`,
    `Always set status to "results" and leave clarifyingQuestions empty. Return about ${batchSize} NEW concrete gift ideas (not a huge dump — about ${batchSize} is the target).`,
    "This is a continuation: do NOT ask clarifying questions. Invent fresh ideas that still honor the original brief.",
    "CRITICAL: Never repeat titles already shown (exact or trivial rewordings). Prefer different brands, product types, and materials than the excluded list.",
    "When multiple tastes/angles exist, keep covering them — fill gaps and vary product types within each angle.",
    "If disliked titles are listed, steer clearly away from those products and near-clones.",
    "If liked titles are listed, gently prefer neighboring ideas in a similar spirit without cloning them.",
    DEEPER_THINKING_RULES,
    UNIQUENESS_RULES,
    PERSONALIZATION_RULES,
    DIVERSITY_CONTRACT,
    BUY_LINK_RULES,
    NO_PDP_IDEA_RULES,
    IMAGE_RULES,
  ].join("\n");
}

function buildExpandUserPrompt(
  query: string,
  parsed: ParsedGiftQuery,
  brief: PersonalizationBrief,
  excludeTitles: string[],
  dislikedTitles: string[],
  likedTitles: string[],
  batchSize: number,
  similarTo?: SimilarGiftSeed | null,
): string {
  const lines = [
    `Gift request: ${query}`,
    `Parsed hints: ${JSON.stringify(parsed)}`,
    formatBriefForPrompt(brief),
    formatAnglesForPrompt(parsed, brief),
    `CONTINUATION: invent about ${batchSize} NEW ideas the shopper has not seen yet.`,
    `Already shown titles (do not repeat or near-duplicate): ${JSON.stringify(excludeTitles)}`,
  ];
  if (dislikedTitles.length) {
    lines.push(
      `Disliked titles (steer away; shopper feedback): ${JSON.stringify(dislikedTitles)}`,
    );
  }
  if (likedTitles.length) {
    lines.push(
      `Liked titles (prefer more in this spirit, without cloning): ${JSON.stringify(likedTitles)}`,
    );
  }
  if (similarTo) {
    lines.push(
      `This continuation is for Find similar — stay in the same genre as: ${similarTo.name} (${similarTo.category || "infer genre"}). Never return the seed itself.`,
    );
    lines.push(buildSimilarSeedBrief(similarTo));
  }
  lines.push(
    "Vary brands, materials, price bands, and product types vs the already-shown list while staying on-brief.",
  );
  return lines.join("\n");
}

function ideasFromPayload(payload: AiPayload | null): AiIdeaInput[] {
  if (!payload || !Array.isArray(payload.ideas)) return [];
  return payload.ideas.filter(
    (idea) => idea && typeof idea === "object" && typeof idea.name === "string",
  );
}

/**
 * Option C: parallel per-angle Grok calls, then merge into one pool.
 * Falls back to [] when every angle call fails (caller may try single-pass).
 */
async function searchMultiAngleWithAi(
  config: GrokChatConfig,
  query: string,
  parsed: ParsedGiftQuery,
  brief: PersonalizationBrief,
  angles: string[],
  tasteMemory?: TasteMemorySignal[],
): Promise<AiIdeaInput[]> {
  const ideaCount = Math.max(
    6,
    Math.ceil(RESULT_POOL_SIZE / Math.max(angles.length, 1)),
  );
  const angleConfig = {
    ...config,
    // Slightly cooler than the blob path so each lane stays focused.
    temperature: 0.7,
    maxTokens: 4500,
  };

  const settled = await Promise.all(
    angles.map(async (angle) => {
      try {
        const payload = await callGrokChat(
          angleConfig,
          buildAngleSystemPrompt(angle, ideaCount),
          buildAngleUserPrompt(
            query,
            parsed,
            brief,
            angle,
            angles,
            ideaCount,
            tasteMemory,
          ),
        );
        const ideas = ideasFromPayload(payload);
        // Stamp primaryAngle when the model omitted it so diversity ranking
        // can still cover this lane on the first page.
        return ideas.map((idea) => ({
          ...idea,
          primaryAngle:
            (typeof idea.primaryAngle === "string" && idea.primaryAngle.trim()) ||
            (typeof idea.primaryTaste === "string" && idea.primaryTaste.trim()) ||
            angle,
        }));
      } catch (error) {
        console.error(`AI gift search angle error (${angle})`, error);
        return [] as AiIdeaInput[];
      }
    }),
  );

  return settled.flat();
}

/** Keep invent headroom after a possibly long web_search (route ~120s). */
const GAP_INVENT_TIMEOUT_MS = 40_000;

/**
 * Invent concrete fill-in ideas when search-first left gaps (no Buy required).
 * Always force results — clarifying already happened (or forceResults).
 */
async function inventGapIdeas(
  apiKey: string,
  query: string,
  parsed: ParsedGiftQuery,
  brief: PersonalizationBrief,
  gapCount: number,
  tasteMemory: TasteMemorySignal[],
  excludeTitles: string[],
): Promise<GiftResultIdea[]> {
  if (gapCount <= 0) return [];

  const shapeOpts = { tasteMemory, forSimilar: false };
  const multiAngles = selectMultiPassAngles(parsed, brief);
  // Multi-angle only when we still need a substantial fill and have 2+ tastes.
  // Skip multi-angle when the gap is the whole pool after a search miss — one
  // call is faster and still lands concrete ideas.
  const useMultiAngle =
    gapCount >= PAGE_SIZE &&
    gapCount < RESULT_POOL_SIZE &&
    multiAngles.length >= 2;

  if (useMultiAngle) {
    const config = resolveGrokConfig(apiKey, 0.7, 2800);
    const merged = await searchMultiAngleWithAi(
      config,
      query,
      parsed,
      brief,
      multiAngles,
      tasteMemory,
    );
    if (merged.length) {
      const mapped = shapeIdeasForQuery(mapIdeas(merged), parsed, shapeOpts);
      return mapped
        .filter((idea) => !titleMatchesAny(idea.name, excludeTitles))
        .slice(0, gapCount);
    }
  }

  const config = resolveGrokConfig(apiKey, 0.72, Math.min(4000, 1000 + gapCount * 160));
  const system = [
    buildPrimarySystemPrompt(true),
    `GAP FILL: return about ${gapCount} NEW concrete gift ideas (not a huge dump).`,
    "These fill slots after real product-page search. Prefer ideas that still fit when no Buy URL is known — write concrete no-PDP descriptions.",
    "Do not ask clarifying questions. Leave clarifyingQuestions empty.",
  ].join("\n");
  const user = [
    buildPrimaryUserPrompt(query, parsed, brief, true, tasteMemory),
    excludeTitles.length
      ? `Already have these titles from search (do not repeat or near-duplicate): ${JSON.stringify(excludeTitles)}`
      : "",
    `Return about ${gapCount} ideas.`,
  ]
    .filter(Boolean)
    .join("\n");

  const json = await callGrokChat(config, system, user, GAP_INVENT_TIMEOUT_MS);
  const rawIdeas = ideasFromPayload(json);
  if (!rawIdeas.length) return [];
  return shapeIdeasForQuery(mapIdeas(rawIdeas, gapCount + 4), parsed, shapeOpts)
    .filter((idea) => !titleMatchesAny(idea.name, excludeTitles))
    .slice(0, gapCount);
}

async function expandWithAi(
  query: string,
  options: GiftSearchOptions,
): Promise<AiAttempt> {
  const apiKey = process.env.GIFTGURU_AI_API_KEY;
  if (!apiKey) return { type: "fail", reason: "missing_key" };

  const parsed = parseGiftQuery(query);
  const brief = buildPersonalizationBrief(parsed);
  const similarTo = normalizeSeed(options.similarTo);
  const { excludeIdeas, dislikedTitles, likedTitles } = normalizeExpandHints(options);
  const excludeTitles = excludeIdeas.map((item) => item.name);
  const batchSize = EXPAND_BATCH_SIZE;

  try {
    // One continuation call (not a full multi-angle fan-out) to keep latency/cost bounded.
    const config = resolveGrokConfig(apiKey, similarTo ? 0.7 : 0.78, 4000);
    const system = similarTo
      ? [
          buildSimilarSystemPrompt(similarTo),
          `CONTINUATION BATCH: return about ${batchSize} NEW alternatives only.`,
          "Do not ask clarifying questions. Skip anything already shown or disliked.",
        ].join("\n")
      : buildExpandSystemPrompt(batchSize);
    const json = await callGrokChat(
      config,
      system,
      buildExpandUserPrompt(
        query,
        parsed,
        brief,
        excludeTitles,
        dislikedTitles,
        likedTitles,
        batchSize,
        similarTo,
      ),
    );
    if (!json) return { type: "fail", reason: "ai_empty" };

    let mapped = mapIdeas(ideasFromPayload(json), batchSize + 4);
    if (similarTo) {
      mapped = filterToSameGenre(filterOutSeedMatches(mapped, similarTo), similarTo);
    }
    const ideas = filterExpandedIdeas(
      shapeIdeasForQuery(mapped, parsed),
      excludeIdeas,
      dislikedTitles,
    ).slice(0, batchSize);

    const lane = similarTo
      ? resolveGenreSignature(similarTo).productType ||
        similarTo.category ||
        "nearby"
      : null;

    return {
      type: "ok",
      result: {
        status: "results",
        ideas,
        parsed,
        provider: "ai",
        expanded: true,
        moreAvailable: ideas.length > 0,
        similarTo: similarTo
          ? { id: similarTo.id, name: similarTo.name }
          : undefined,
        note: similarTo
          ? ideas.length
            ? `More similar ${lane} picks to “${similarTo.name}”.`
            : `Couldn’t find more unique ${lane} picks right now.`
          : ideas.length
            ? "More ideas for this search."
            : "Couldn’t find more unique ideas right now — try again in a moment.",
      },
    };
  } catch (error) {
    console.error("AI gift expand error", error);
    return {
      type: "fail",
      reason: failReasonFromError(error),
    };
  }
}

async function searchWithAi(
  query: string,
  options?: GiftSearchOptions,
): Promise<AiAttempt> {
  const apiKey = process.env.GIFTGURU_AI_API_KEY;
  if (!apiKey) return { type: "fail", reason: "missing_key" };

  if (options?.expand === true) {
    return expandWithAi(query, options);
  }

  const parsed = parseGiftQuery(query);
  const brief = buildPersonalizationBrief(parsed);
  const forceResults = options?.forceResults === true;
  const similarTo = normalizeSeed(options?.similarTo);
  const tasteMemory = options?.tasteMemory ?? [];
  const shapeOpts = { tasteMemory, forSimilar: Boolean(similarTo) };

  try {
    if (similarTo) {
      const config = resolveGrokConfig(apiKey, 0.65, 4500);
      const json = await callGrokChat(
        config,
        buildSimilarSystemPrompt(similarTo),
        appendTasteMemory(
          `Find gifts similar to this selected idea (but not the same item).\n${buildSimilarSeedBrief(
            similarTo,
          )}\nSeed JSON: ${JSON.stringify(
            similarTo,
          )}\nOriginal gift request context: ${query || "(none)"}\nParsed hints: ${JSON.stringify(
            parsed,
          )}\n${formatBriefForPrompt(brief)}\n${formatAnglesForPrompt(parsed, brief)}`,
          tasteMemory,
          { forSimilar: true },
        ),
      );
      if (!json) return { type: "fail", reason: "ai_empty" };
      const rawIdeas = ideasFromPayload(json);
      if (!rawIdeas.length) return { type: "fail", reason: "ai_empty" };
      const ideas = shapeIdeasForQuery(
        filterToSameGenre(
          filterOutSeedMatches(mapIdeas(rawIdeas), similarTo),
          similarTo,
        ),
        parsed,
        shapeOpts,
      );
      if (!ideas.length) return { type: "fail", reason: "ai_empty" };
      const lane =
        resolveGenreSignature(similarTo).productType ||
        similarTo.category ||
        "nearby";
      return {
        type: "ok",
        result: {
          status: "results",
          ideas,
          parsed,
          provider: "ai",
          similarTo: { id: similarTo.id, name: similarTo.name },
          note: `Similar ${lane} picks to “${similarTo.name}”.`,
          moreAvailable: true,
        },
      };
    }

    // Thin briefs still use invent-with-clarify (no web_search waste).
    // Search-first runs once the brief is rich enough (or forceResults).
    const readyForSearch = forceResults || isQuerySpecificEnough(parsed);

    if (!readyForSearch) {
      const config = resolveGrokConfig(apiKey, 0.72, 5000);
      const json = await callGrokChat(
        config,
        buildPrimarySystemPrompt(false),
        buildPrimaryUserPrompt(query, parsed, brief, false, tasteMemory),
      );
      if (!json) return { type: "fail", reason: "ai_empty" };

      const questions = normalizeQuestions(json.clarifyingQuestions);
      const wantsClarify =
        json.status === "needs_clarification" ||
        (questions.length >= 2 &&
          (!Array.isArray(json.ideas) || json.ideas.length === 0));

      if (wantsClarify) {
        const prompts =
          questions.length >= 2 ? questions : buildClarifyingQuestions(parsed);
        return {
          type: "ok",
          result: {
            status: "needs_clarification",
            ideas: [],
            parsed,
            provider: "ai",
            clarifyingQuestions: prompts.slice(0, 4),
            note: clarificationNote(parsed),
          },
        };
      }

      // Model chose to invent despite a thin brief — still prefer search when
      // it returned ideas; otherwise map invent and verify.
      const rawIdeas = ideasFromPayload(json);
      if (!rawIdeas.length) return { type: "fail", reason: "ai_empty" };
      const ideas = shapeIdeasForQuery(mapIdeas(rawIdeas), parsed, shapeOpts);
      return {
        type: "ok",
        result: await withFirstPageVerify({
          status: "results",
          ideas,
          parsed,
          provider: "ai",
          moreAvailable: true,
        }),
      };
    }

    // --- Search-first primary path ---
    // 1) Real PDPs from web_search (source∩PDP keep gate)
    // 2) Invent concrete fill-ins only for remaining slots
    // 3) Verify leftover first-page invent ideas when still missing Buy
    let searched: GiftResultIdea[] = [];
    try {
      searched = await searchShopProducts({
        query,
        parsed,
        brief,
        tasteMemory,
        // Aim for a shoppable first page (+ a couple); invent fills to pool size.
        targetCount: Math.min(RESULT_POOL_SIZE, PAGE_SIZE + 2),
      });
    } catch (error) {
      console.error("Search-first primary error", error);
      searched = [];
    }

    // Search miss / empty keep-set → classic invent (+ optional multi-angle)
    // with the full invent timeout, then first-page verify.
    if (!searched.length) {
      const multiAngles = selectMultiPassAngles(parsed, brief);
      const useMultiAngle = multiAngles.length >= 2;
      if (useMultiAngle) {
        const config = resolveGrokConfig(apiKey, 0.7, 2800);
        const mergedAngles = await searchMultiAngleWithAi(
          config,
          query,
          parsed,
          brief,
          multiAngles,
          tasteMemory,
        );
        if (mergedAngles.length > 0) {
          const ideas = shapeIdeasForQuery(
            mapIdeas(mergedAngles),
            parsed,
            shapeOpts,
          );
          if (ideas.length) {
            return {
              type: "ok",
              result: await withFirstPageVerify({
                status: "results",
                ideas,
                parsed,
                provider: "ai",
                moreAvailable: true,
              }),
            };
          }
        }
      }

      const config = resolveGrokConfig(apiKey, 0.72, 5000);
      const json = await callGrokChat(
        config,
        buildPrimarySystemPrompt(true),
        buildPrimaryUserPrompt(query, parsed, brief, true, tasteMemory),
      );
      if (!json) return { type: "fail", reason: "ai_empty" };
      const rawIdeas = ideasFromPayload(json);
      if (!rawIdeas.length) return { type: "fail", reason: "ai_empty" };
      const ideas = shapeIdeasForQuery(mapIdeas(rawIdeas), parsed, shapeOpts);
      return {
        type: "ok",
        result: await withFirstPageVerify({
          status: "results",
          ideas,
          parsed,
          provider: "ai",
          moreAvailable: true,
        }),
      };
    }

    const gapCount = Math.max(0, RESULT_POOL_SIZE - searched.length);
    let invented: GiftResultIdea[] = [];
    if (gapCount > 0) {
      try {
        invented = await inventGapIdeas(
          apiKey,
          query,
          parsed,
          brief,
          gapCount,
          tasteMemory,
          searched.map((idea) => idea.name),
        );
      } catch (error) {
        console.error("Invent gap-fill error", error);
        // Search hits alone are enough to return results.
      }
    }

    const merged = mergeSearchAndInvent(searched, invented, RESULT_POOL_SIZE);
    if (!merged.length) {
      return { type: "fail", reason: "ai_empty" };
    }

    const ideas = shapeIdeasForQuery(merged, parsed, shapeOpts);
    const shoppable = searched.length;
    return {
      type: "ok",
      result: await withFirstPageVerify({
        status: "results",
        ideas,
        parsed,
        provider: "ai",
        moreAvailable: true,
        note: `Found ${shoppable} shoppable product page${shoppable === 1 ? "" : "s"}; filled remaining slots with concrete ideas.`,
      }),
    };
  } catch (error) {
    console.error("AI gift search error", error);
    return {
      type: "fail",
      reason: failReasonFromError(error),
    };
  }
}

async function resolveAiOrSample(
  query: string,
  options?: GiftSearchOptions,
  extras?: Partial<GiftSearchResult>,
): Promise<GiftSearchResult> {
  const attempt = await searchWithAi(query, options);
  if (attempt.type === "ok") return attempt.result;
  if (options?.allowSampleFallback === true) {
    return await searchSample(query, options);
  }
  return aiUnavailableResult(query, attempt.reason, extras);
}

async function searchSample(
  query: string,
  options?: GiftSearchOptions,
): Promise<GiftSearchResult> {
  const parsed = parseGiftQuery(query);
  const similarTo = normalizeSeed(options?.similarTo);
  const expanding = options?.expand === true;
  const { excludeIdeas, dislikedTitles } = normalizeExpandHints(options);
  const tasteMemory = options?.tasteMemory ?? [];

  if (similarTo) {
    const matched = matchSimilarSampleCatalog(similarTo, parsed);
    const ranked = applyTasteMemoryRanking(matched.ideas, tasteMemory, {
      forSimilar: true,
    });
    if (!expanding) {
      return {
        ...matched,
        ideas: ranked,
        moreAvailable: ranked.length > 0,
      };
    }
    const ideas = filterExpandedIdeas(
      ranked,
      excludeIdeas,
      dislikedTitles,
    ).slice(0, EXPAND_BATCH_SIZE);
    return {
      ...matched,
      ideas,
      expanded: true,
      moreAvailable: false,
      note: ideas.length
        ? "More nearby alternatives from GiftGuru360’s starter gift list."
        : "No more starter-list alternatives for this item.",
    };
  }

  if (!expanding && !options?.forceResults && !isQuerySpecificEnough(parsed)) {
    return {
      status: "needs_clarification",
      ideas: [],
      parsed,
      provider: "sample",
      clarifyingQuestions: buildClarifyingQuestions(parsed),
      note: clarificationNote(parsed),
    };
  }

  const matched = matchSampleCatalog(parsed);
  const ranked = applyTasteMemoryRanking(matched.ideas, tasteMemory);
  if (!expanding) {
    // Sample catalog already carries curated PDPs; still run verify no-op path
    // only when Buy is missing so behavior stays consistent.
    return withFirstPageVerify({
      ...matched,
      ideas: ranked,
      status: "results",
      moreAvailable: true,
    });
  }

  const ideas = filterExpandedIdeas(
    ranked,
    excludeIdeas,
    dislikedTitles,
  ).slice(0, EXPAND_BATCH_SIZE);

  return {
    ...matched,
    status: "results",
    ideas,
    expanded: true,
    // Sample catalog is finite — once we've filtered shown items, don't keep spinning.
    moreAvailable: false,
    note: ideas.length
      ? "More picks from GiftGuru360’s starter gift list."
      : "No more starter-list ideas for this search — try richer details or reconnect AI.",
  };
}

export const giftProvider: GiftSearchProvider = {
  async search(query: string, options?: GiftSearchOptions): Promise<GiftSearchResult> {
    const similarTo = normalizeSeed(options?.similarTo);
    const trimmed = query.trim();
    const expanding = options?.expand === true;

    if (similarTo) {
      // Similar search always returns ideas or an honest AI failure
      // (never clarifying prompts; never silent starter-catalog primary).
      const contextQuery = trimmed || similarTo.name;
      return await resolveAiOrSample(
        contextQuery,
        {
          ...options,
          similarTo,
          forceResults: true,
        },
        {
          similarTo: { id: similarTo.id, name: similarTo.name },
        },
      );
    }

    if (!trimmed) {
      if (expanding) {
        return {
          status: "results",
          ideas: [],
          parsed: { raw: "", likes: [] },
          provider: "ai",
          expanded: true,
          moreAvailable: false,
          note: "Enter a gift request to get ideas.",
        };
      }
      return {
        status: "needs_clarification",
        ideas: [],
        parsed: { raw: "", likes: [] },
        provider: "ai",
        clarifyingQuestions: buildClarifyingQuestions({ raw: "", likes: [] }),
        note: "Enter a gift request to get ideas.",
      };
    }

    // Ambiguous tastes (e.g. china = porcelain vs travel) get a quick clarify
    // even when the rest of the brief is rich — before invent runs.
    if (!expanding && !options?.forceResults) {
      const parsedEarly = parseGiftQuery(trimmed);
      const ambiguous = ambiguousTasteQuestions(parsedEarly);
      if (ambiguous.length > 0) {
        const extras = isQuerySpecificEnough(parsedEarly)
          ? []
          : buildClarifyingQuestions(parsedEarly).filter(
              (q) => !ambiguous.includes(q),
            );
        return {
          status: "needs_clarification",
          ideas: [],
          parsed: parsedEarly,
          provider: "ai",
          clarifyingQuestions: [...ambiguous, ...extras].slice(0, 4),
          note: clarificationNote(parsedEarly),
        };
      }
    }

    // Expand never asks clarifying questions — force results on every path.
    const searchOptions: GiftSearchOptions | undefined = expanding
      ? { ...options, forceResults: true, expand: true }
      : options;

    return await resolveAiOrSample(trimmed, searchOptions);
  },
};
