import { noteGrokUsage } from "./api-spend";
import { anglesFromQuery, filterNearDuplicatesOf } from "./diversity";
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
  PIPELINE_SOFT_DEADLINE_MS as SHARED_PIPELINE_SOFT_DEADLINE_MS,
  SIMILAR_PIPELINE_SOFT_DEADLINE_MS as SHARED_SIMILAR_PIPELINE_SOFT_DEADLINE_MS,
} from "./search-duration";
import {
  buildSimilarSeedBrief,
  filterOutSeedMatches,
  filterToSameGenre,
  isSameGiftIdentity,
  normalizeGiftTitle,
  resolveGenreSignature,
} from "./similar";
import {
  formatModifiersForPrompt,
  mergeSearchQuery,
  sanitizeModifiers,
} from "./search-modifiers";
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
import {
  prioritizeVerifiedOnFirstPage,
  verifyFirstPageProducts,
} from "./verify-products";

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
/** Invent/chat ceiling — raised so detailed hunts can finish under the long soft wall. */
const GROK_CHAT_TIMEOUT_MS = 120_000;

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
  /** Safe provider code/type only — never the API key or full raw body. */
  errorType?: string;
  constructor(status: number, errorType?: string) {
    super(
      errorType ? `Grok HTTP ${status} (${errorType})` : `Grok HTTP ${status}`,
    );
    this.name = "GrokHttpError";
    this.status = status;
    this.errorType = errorType;
  }
}

type AiUnavailableReason = NonNullable<GiftSearchResult["unavailableReason"]>;

type AiFailInfo = {
  reason: AiUnavailableReason;
  /** Safe detail for the UI (HTTP status + optional provider error type). */
  detail?: string;
};

type AiAttempt =
  | { type: "ok"; result: GiftSearchResult }
  | { type: "fail"; reason: AiUnavailableReason; detail?: string };

function unavailableNote(reason: AiUnavailableReason): string {
  switch (reason) {
    case "missing_key":
      return "Personalized AI gift ideas aren’t connected right now — the live app needs a valid GIFTGURU_AI_API_KEY in App Secrets. Retry after the key is set, or optionally browse the small starter list (same for everyone — not tailored).";
    case "ai_timeout":
      return "Gift ideas took too long this time (the AI helper timed out). Retry for personalized picks — we won’t recycle the same starter catalog by default.";
    case "ai_empty":
      return "We couldn’t build a usable gift list from search or invent just now (empty AI response). Retry for a fresh personalized list — we won’t fall back to the same starter catalog automatically.";
    case "ai_error":
    default:
      return "Personalized AI gift ideas aren’t available right now (the AI helper rejected the request). Check that GIFTGURU_AI_API_KEY in App Secrets is a valid xAI key, then retry — we won’t show the same starter catalog as if it were your search.";
  }
}

/** Server-side AI key: trim so whitespace-only does not look "configured". */
function resolveAiApiKey(): string {
  return (process.env.GIFTGURU_AI_API_KEY || "").trim();
}

/** Keep only short alphanumeric provider codes — never echo free-text messages. */
function sanitizeProviderErrorType(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim().slice(0, 80);
  if (!/^[a-zA-Z0-9._-]+$/.test(trimmed)) return undefined;
  return trimmed;
}

async function readSafeGrokErrorType(
  response: Response,
): Promise<string | undefined> {
  try {
    const data = (await response.clone().json()) as {
      error?: { code?: unknown; type?: unknown };
      code?: unknown;
      type?: unknown;
    };
    return (
      sanitizeProviderErrorType(data.error?.code) ||
      sanitizeProviderErrorType(data.error?.type) ||
      sanitizeProviderErrorType(data.code) ||
      sanitizeProviderErrorType(data.type)
    );
  } catch {
    return undefined;
  }
}

function formatUnavailableDetail(
  status: number,
  errorType?: string,
): string {
  return errorType ? `HTTP ${status} · ${errorType}` : `HTTP ${status}`;
}

function failInfoFromError(error: unknown): AiFailInfo {
  if (isAbortError(error)) return { reason: "ai_timeout" };
  if (error instanceof GrokHttpError) {
    if (error.status === 401 || error.status === 403) {
      return {
        reason: "missing_key",
        detail: formatUnavailableDetail(error.status, error.errorType),
      };
    }
    return {
      reason: "ai_error",
      detail: formatUnavailableDetail(error.status, error.errorType),
    };
  }
  return { reason: "ai_error" };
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

function aiFail(
  reason: AiUnavailableReason,
  detail?: string,
): Extract<AiAttempt, { type: "fail" }> {
  return detail ? { type: "fail", reason, detail } : { type: "fail", reason };
}

/** Soft wall for primary search→invent→verify (see search-duration.ts). */
export const PIPELINE_SOFT_DEADLINE_MS = SHARED_PIPELINE_SOFT_DEADLINE_MS;

/** Reserve for Buy verify after invent / last-chance (keep verify in the plan). */
const VERIFY_RESERVE_MS = 55_000;

/**
 * Only skip last-chance invent when almost out of soft deadline (near host cut).
 * Specific searches are allowed to take longer — do not rush past invent.
 */
const LAST_CHANCE_MIN_REMAINING_MS = 70_000;

/** Find similar shares the primary soft wall — do not cut short. */
export const SIMILAR_PIPELINE_SOFT_DEADLINE_MS =
  SHARED_SIMILAR_PIPELINE_SOFT_DEADLINE_MS;

export function msUntilPipelineDeadline(
  startedAtMs: number,
  nowMs: number = Date.now(),
  softDeadlineMs: number = PIPELINE_SOFT_DEADLINE_MS,
): number {
  return Math.max(0, softDeadlineMs - (nowMs - startedAtMs));
}

async function withFirstPageVerify(
  result: GiftSearchResult,
  options?: {
    budgetMs?: number;
    onPartial?: (result: GiftSearchResult) => void;
  },
): Promise<GiftSearchResult> {
  if (result.status !== "results" || !result.ideas.length) return result;
  // Expand stays invent-only (Load more). Find similar now verifies PDPs.
  if (result.expanded) return result;
  const leading = result.ideas.slice(0, PAGE_SIZE);
  const missingBuy = leading.filter((idea) => !idea.url);
  // First page already shoppable, or nothing left to look up.
  if (!missingBuy.length) {
    return {
      ...result,
      ideas: prioritizeVerifiedOnFirstPage(result.ideas, PAGE_SIZE),
    };
  }
  // Show ideas immediately while Buy lookup runs — Buy-first so Find similar
  // (and primary) do not flash a full page of “Look up this idea” when search
  // already found product pages.
  const early: GiftSearchResult = {
    ...result,
    ideas: prioritizeVerifiedOnFirstPage(result.ideas, PAGE_SIZE),
  };
  try {
    options?.onPartial?.(early);
  } catch (error) {
    console.error("Gift search onPartial error", error);
  }
  // Soft-fail open: verify attaches Buy only on strict title matches and
  // never drops ideas. When budget is tight, skip so ideas still return.
  try {
    const ideas = await verifyFirstPageProducts(early.ideas, {
      budgetMs: options?.budgetMs,
    });
    return { ...early, ideas };
  } catch (error) {
    console.error("First-page PDP verify error", error);
    return early;
  }
}

/** Build a same-genre product search brief from a Find similar seed. */
function buildSimilarSearchQuery(
  originalQuery: string,
  similarTo: SimilarGiftSeed,
): string {
  const genre = resolveGenreSignature(similarTo);
  const lane =
    genre.productType || similarTo.category || genre.category || "gift";
  const parts = [
    originalQuery?.trim() || null,
    `Find buyable products similar to: ${similarTo.name}`,
    `Stay in the same genre/category: ${lane}`,
    similarTo.whyItFits ? `Seed context: ${similarTo.whyItFits}` : null,
    typeof similarTo.priceApprox === "number" && similarTo.priceApprox > 0
      ? `Prefer a nearby price band around $${Math.round(similarTo.priceApprox)}`
      : null,
    "Return distinct alternatives — not the same product.",
  ];
  return parts.filter(Boolean).join(". ");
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
  /** Some model replies use gifts[] instead of ideas[]. */
  gifts?: AiIdeaInput[];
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
    const errorType = await readSafeGrokErrorType(response);
    console.error(
      "AI gift search failed",
      response.status,
      errorType || "(no error type)",
    );
    throw new GrokHttpError(response.status, errorType);
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    usage?: unknown;
  };
  noteGrokUsage(data.usage);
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
  modifiers?: string[],
): string {
  const steerBlock = formatModifiersForPrompt(modifiers ?? []);
  return appendTasteMemory(
    [
      `Gift request: ${query}`,
      `Parsed hints: ${JSON.stringify(parsed)}`,
      formatBriefForPrompt(brief),
      formatAnglesForPrompt(parsed, brief),
      `Local specificity hint: ${
        isQuerySpecificEnough(parsed) ? "likely_specific" : "likely_generic"
      }`,
      `forceResults: ${forceResults}`,
      steerBlock,
    ]
      .filter(Boolean)
      .join("\n"),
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
  modifiers?: string[],
): string {
  const lines = [
    `Gift request: ${query}`,
    `Parsed hints: ${JSON.stringify(parsed)}`,
    formatBriefForPrompt(brief),
    formatAnglesForPrompt(parsed, brief),
    formatModifiersForPrompt(modifiers ?? []),
    `CONTINUATION: invent about ${batchSize} NEW ideas the shopper has not seen yet.`,
    `Already shown titles (do not repeat or near-duplicate): ${JSON.stringify(excludeTitles)}`,
  ].filter(Boolean);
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
  if (!payload) return [];
  const raw = Array.isArray(payload.ideas)
    ? payload.ideas
    : Array.isArray(payload.gifts)
      ? payload.gifts
      : [];
  return raw.filter(
    (idea) => idea && typeof idea === "object" && typeof idea.name === "string",
  );
}

/**
 * Invent budget from t=0 (runs in parallel with web_search). Match the chat
 * ceiling: on the published host invent often needs ~40–70s under load, and
 * the old 55s abort was swallowed into [] → status "unavailable" / ai_empty
 * ("We couldn’t invent gifts for this person") even though invent was mid-flight.
 */
const INVENT_TIMEOUT_MS = GROK_CHAT_TIMEOUT_MS;

/** Minimum invent budget — below this, inventGapIdeas used to soft-skip to []. */
const MIN_INVENT_TIMEOUT_MS = 12_000;

/** Last-chance invent after parallel miss — needs real headroom, not a stub. */
const LAST_CHANCE_INVENT_TIMEOUT_MS = 90_000;

type InventOutcome = {
  ideas: GiftResultIdea[];
  timedOut: boolean;
  /** Set when invent threw — must not be masked as ai_empty. */
  failReason?: AiUnavailableReason;
  /** Safe HTTP/provider detail when invent threw. */
  failDetail?: string;
};

/**
 * Invent concrete gift ideas (no Buy required). Always force results —
 * clarifying already happened (or forceResults). Single invent call (no
 * multi-angle). Started in parallel with web_search so leftover-time
 * starvation cannot wipe the result list.
 */
async function inventGapIdeas(
  apiKey: string,
  query: string,
  parsed: ParsedGiftQuery,
  brief: PersonalizationBrief,
  gapCount: number,
  tasteMemory: TasteMemorySignal[],
  excludeTitles: string[],
  timeoutMs: number = INVENT_TIMEOUT_MS,
  modifiers?: string[],
): Promise<GiftResultIdea[]> {
  if (gapCount <= 0) return [];
  const budget = Math.max(timeoutMs, MIN_INVENT_TIMEOUT_MS);

  const shapeOpts = { tasteMemory, forSimilar: false };
  const config = resolveGrokConfig(
    apiKey,
    0.72,
    Math.min(4000, 1000 + gapCount * 160),
  );
  const system = [
    buildPrimarySystemPrompt(true),
    `Return about ${gapCount} NEW concrete gift ideas (not a huge dump).`,
    "Product-page search may attach Buy links separately — when you omit url, write concrete findable descriptions (real brand + product type + materials/size) so a later lookup can match a real product page.",
    "Prefer real, currently sold product names (brand + collection/model + item type) over vague category labels — e.g. “Royal Copenhagen Blue Fluted Plain dinner plate”, not “nice porcelain plate”. That makes Buy links easier to attach.",
    "Do not ask clarifying questions. Leave clarifyingQuestions empty.",
  ].join("\n");
  const user = [
    buildPrimaryUserPrompt(query, parsed, brief, true, tasteMemory, modifiers),
    excludeTitles.length
      ? `Already have these titles from search (do not repeat or near-duplicate): ${JSON.stringify(excludeTitles)}`
      : "",
    `Return about ${gapCount} ideas.`,
  ]
    .filter(Boolean)
    .join("\n");

  const json = await callGrokChat(config, system, user, budget);
  const rawIdeas = ideasFromPayload(json);
  if (!rawIdeas.length) return [];
  return shapeIdeasForQuery(mapIdeas(rawIdeas, gapCount + 4), parsed, shapeOpts)
    .filter((idea) => !titleMatchesAny(idea.name, excludeTitles))
    .slice(0, gapCount);
}

async function inventGapIdeasOutcome(
  apiKey: string,
  query: string,
  parsed: ParsedGiftQuery,
  brief: PersonalizationBrief,
  gapCount: number,
  tasteMemory: TasteMemorySignal[],
  excludeTitles: string[],
  timeoutMs: number = INVENT_TIMEOUT_MS,
  modifiers?: string[],
): Promise<InventOutcome> {
  try {
    const ideas = await inventGapIdeas(
      apiKey,
      query,
      parsed,
      brief,
      gapCount,
      tasteMemory,
      excludeTitles,
      timeoutMs,
      modifiers,
    );
    return { ideas, timedOut: false };
  } catch (error) {
    console.error("Invent outcome error", error);
    const info = failInfoFromError(error);
    return {
      ideas: [],
      timedOut: isAbortError(error),
      failReason: info.reason,
      failDetail: info.detail,
    };
  }
}

async function expandWithAi(
  query: string,
  options: GiftSearchOptions,
): Promise<AiAttempt> {
  const apiKey = resolveAiApiKey();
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
        options.modifiers,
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
    const info = failInfoFromError(error);
    return aiFail(info.reason, info.detail);
  }
}

async function searchWithAi(
  query: string,
  options?: GiftSearchOptions,
): Promise<AiAttempt> {
  const apiKey = resolveAiApiKey();
  if (!apiKey) return { type: "fail", reason: "missing_key" };

  if (options?.expand === true) {
    return expandWithAi(query, options);
  }

  const parsed = parseGiftQuery(query);
  const brief = buildPersonalizationBrief(parsed);
  const forceResults = options?.forceResults === true;
  const similarTo = normalizeSeed(options?.similarTo);
  const tasteMemory = options?.tasteMemory ?? [];
  const modifiers = sanitizeModifiers(options?.modifiers);
  const shapeOpts = { tasteMemory, forSimilar: Boolean(similarTo) };

  try {
    if (similarTo) {
      // Find similar: same long budget as primary — search + invent + Buy verify.
      // Soft-fail verify only near the hard host cut-off; prefer finishing.
      const genre = resolveGenreSignature(similarTo);
      const lane =
        genre.productType || similarTo.category || genre.category || "nearby";
      const similarBrief = buildPersonalizationBrief(parsed);
      const pipelineStartedAt = Date.now();
      const similarRemaining = () =>
        msUntilPipelineDeadline(
          pipelineStartedAt,
          Date.now(),
          SIMILAR_PIPELINE_SOFT_DEADLINE_MS,
        );

      // Full invent window unless we're already near the soft wall.
      const inventBudget = Math.max(
        MIN_INVENT_TIMEOUT_MS,
        Math.min(INVENT_TIMEOUT_MS, similarRemaining() - VERIFY_RESERVE_MS),
      );

      const inventPromise = (async (): Promise<InventOutcome> => {
        try {
          const config = resolveGrokConfig(apiKey, 0.65, 4500);
          const json = await callGrokChat(
            config,
            buildSimilarSystemPrompt(similarTo),
            appendTasteMemory(
              [
                `Find gifts similar to this selected idea (but not the same item).`,
                buildSimilarSeedBrief(similarTo),
                `Seed JSON: ${JSON.stringify(similarTo)}`,
                `Original gift request context: ${query || "(none)"}`,
                `Parsed hints: ${JSON.stringify(parsed)}`,
                formatBriefForPrompt(brief),
                formatAnglesForPrompt(parsed, brief),
                formatModifiersForPrompt(modifiers),
              ]
                .filter(Boolean)
                .join("\n"),
              tasteMemory,
              { forSimilar: true },
            ),
            inventBudget,
          );
          if (!json) {
            return { ideas: [], timedOut: false, failReason: "ai_empty" };
          }
          const rawIdeas = ideasFromPayload(json);
          if (!rawIdeas.length) {
            return { ideas: [], timedOut: false, failReason: "ai_empty" };
          }
          const invented = shapeIdeasForQuery(
            filterToSameGenre(
              filterOutSeedMatches(mapIdeas(rawIdeas), similarTo),
              similarTo,
            ),
            parsed,
            shapeOpts,
          );
          return { ideas: invented, timedOut: false };
        } catch (error) {
          console.error("Find similar invent error", error);
          const info = failInfoFromError(error);
          return {
            ideas: [],
            timedOut: isAbortError(error),
            failReason: info.reason,
            failDetail: info.detail,
          };
        }
      })();

      let searched: GiftResultIdea[] = [];
      try {
        // Full product-page search window (same as primary); no early cut.
        searched = await searchShopProducts({
          query: buildSimilarSearchQuery(query, similarTo),
          parsed,
          brief: similarBrief,
          tasteMemory,
          targetCount: Math.min(RESULT_POOL_SIZE, PAGE_SIZE + 2),
          avoidTitles: [similarTo.name],
        });
        searched = filterToSameGenre(
          filterOutSeedMatches(searched, similarTo),
          similarTo,
        );
      } catch (error) {
        console.error("Find similar search-first error", error);
        searched = [];
      }

      const finishSimilar = async (
        ideas: GiftResultIdea[],
        note: string,
      ): Promise<AiAttempt> => {
        if (!ideas.length) return { type: "fail", reason: "ai_empty" };
        // budgetMs lets verify skip only when remaining < ~10s (hard cut-off).
        return {
          type: "ok",
          result: await withFirstPageVerify(
            {
              status: "results",
              ideas,
              parsed,
              provider: "ai",
              similarTo: { id: similarTo.id, name: similarTo.name },
              note,
              moreAvailable: true,
            },
            {
              budgetMs: similarRemaining(),
              onPartial: options?.onPartial,
            },
          ),
        };
      };

      if (searched.length >= PAGE_SIZE) {
        const ideas = shapeIdeasForQuery(searched, parsed, shapeOpts);
        return finishSimilar(
          ideas,
          `Similar ${lane} picks to “${similarTo.name}”.`,
        );
      }

      const inventOutcome = await inventPromise;
      if (
        !searched.length &&
        !inventOutcome.ideas.length &&
        inventOutcome.failReason &&
        inventOutcome.failReason !== "ai_timeout"
      ) {
        return aiFail(inventOutcome.failReason, inventOutcome.failDetail);
      }

      const merged = mergeSearchAndInvent(
        searched,
        inventOutcome.ideas,
        RESULT_POOL_SIZE,
      );
      if (!merged.length) {
        if (inventOutcome.timedOut) return aiFail("ai_timeout");
        if (inventOutcome.failReason) {
          return aiFail(inventOutcome.failReason, inventOutcome.failDetail);
        }
        return { type: "fail", reason: "ai_empty" };
      }

      const ideas = shapeIdeasForQuery(
        filterToSameGenre(filterOutSeedMatches(merged, similarTo), similarTo),
        parsed,
        shapeOpts,
      );
      const shoppable = ideas.filter((idea) => Boolean(idea.url)).length;
      const nearHardCut = similarRemaining() < 10_000;
      return finishSimilar(
        ideas,
        shoppable
          ? `Similar ${lane} picks to “${similarTo.name}” (with product pages where we found them).`
          : nearHardCut
            ? `Similar ${lane} picks to “${similarTo.name}” (Buy lookup skipped near the time limit — retry for more links).`
            : `Similar ${lane} picks to “${similarTo.name}”.`,
      );
    }

    // Thin briefs still use invent-with-clarify (no web_search waste).
    // Search-first runs once the brief is rich enough (or forceResults).
    const readyForSearch = forceResults || isQuerySpecificEnough(parsed);

    if (!readyForSearch) {
      const config = resolveGrokConfig(apiKey, 0.72, 5000);
      const json = await callGrokChat(
        config,
        buildPrimarySystemPrompt(false),
        buildPrimaryUserPrompt(
          query,
          parsed,
          brief,
          false,
          tasteMemory,
          modifiers,
        ),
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
      if (!ideas.length) return { type: "fail", reason: "ai_empty" };
      return {
        type: "ok",
        result: await withFirstPageVerify(
          {
            status: "results",
            ideas,
            parsed,
            provider: "ai",
            moreAvailable: true,
          },
          { budgetMs: 55_000, onPartial: options?.onPartial },
        ),
      };
    }

    // --- Search + invent in parallel (primary path) ---
    // Live failure mode after PR #25: serial web_search → leftover invent
    // budget often produced status "unavailable" ("We couldn’t invent gifts
    // for this person") when search was empty/slow on the published host.
    // Start invent at t=0 with a full budget; merge shoppable PDPs on top.
    // Prefer search when it already fills a page (don't wait on invent).
    // Never multi-angle after search.
    // Critical: invent aborts must NOT be swallowed into [] silently — that
    // masked live timeouts as ai_empty after PR #26.
    // Soft deadline tracks remaining room under route maxDuration (see search-duration).
    // Niche searches are allowed to run long — we still finish invent + Buy verify.
    const pipelineStartedAt = Date.now();
    const inventPromise = inventGapIdeasOutcome(
      apiKey,
      query,
      parsed,
      brief,
      RESULT_POOL_SIZE,
      tasteMemory,
      [],
      INVENT_TIMEOUT_MS,
      modifiers,
    );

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

    // Enough shoppable hits for a full first page → return them (Load more
    // can invent later). Invent may still finish in the background unused.
    if (searched.length >= PAGE_SIZE) {
      const ideas = shapeIdeasForQuery(searched, parsed, shapeOpts);
      if (!ideas.length) return { type: "fail", reason: "ai_empty" };
      const shoppable = searched.length;
      return {
        type: "ok",
        result: await withFirstPageVerify(
          {
            status: "results",
            ideas,
            parsed,
            provider: "ai",
            moreAvailable: true,
            note: `Found ${shoppable} shoppable product page${shoppable === 1 ? "" : "s"} that fit this request.`,
          },
          {
            budgetMs: msUntilPipelineDeadline(pipelineStartedAt),
            onPartial: options?.onPartial,
          },
        ),
      };
    }

    let inventOutcome: InventOutcome = { ideas: [], timedOut: false };
    try {
      inventOutcome = await inventPromise;
    } catch (error) {
      console.error("Invent await error", error);
      const info = failInfoFromError(error);
      inventOutcome = {
        ideas: [],
        timedOut: isAbortError(error),
        failReason: info.reason,
        failDetail: info.detail,
      };
    }
    let invented = inventOutcome.ideas;
    if (searched.length && invented.length) {
      invented = invented.filter(
        (idea) => !titleMatchesAny(idea.name, searched.map((s) => s.name)),
      );
    }

    // Auth / hard AI failures must not be retried into a fake ai_empty.
    // Live symptom: bad/whitespace App Secret → Grok 400/401 in ~100–200ms →
    // "We couldn’t build a usable gift list…" even though invent never ran.
    if (
      !searched.length &&
      !invented.length &&
      inventOutcome.failReason &&
      inventOutcome.failReason !== "ai_timeout"
    ) {
      return aiFail(inventOutcome.failReason, inventOutcome.failDetail);
    }

    // Last chance: if search missed and parallel invent also came back empty,
    // try one fuller invent. Specific searches may take longer — keep going
    // whenever soft deadline still has invent + verify room.
    let lastChanceTimedOut = false;
    let lastChanceFail: AiUnavailableReason | undefined;
    let lastChanceDetail: string | undefined;
    if (!searched.length && !invented.length) {
      const remaining = msUntilPipelineDeadline(pipelineStartedAt);
      if (remaining >= LAST_CHANCE_MIN_REMAINING_MS) {
        const lastChanceBudget = Math.min(
          LAST_CHANCE_INVENT_TIMEOUT_MS,
          Math.max(MIN_INVENT_TIMEOUT_MS, remaining - VERIFY_RESERVE_MS),
        );
        const lastChance = await inventGapIdeasOutcome(
          apiKey,
          query,
          parsed,
          brief,
          PAGE_SIZE,
          tasteMemory,
          [],
          lastChanceBudget,
          modifiers,
        );
        invented = lastChance.ideas;
        lastChanceTimedOut = lastChance.timedOut;
        lastChanceFail = lastChance.failReason;
        lastChanceDetail = lastChance.failDetail;
      } else {
        console.warn(
          "Skipping last-chance invent — only near hard host cut-off",
          { remaining },
        );
      }
    }

    const merged = mergeSearchAndInvent(searched, invented, RESULT_POOL_SIZE);
    if (!merged.length) {
      if (
        lastChanceFail &&
        lastChanceFail !== "ai_timeout" &&
        !inventOutcome.timedOut
      ) {
        return aiFail(lastChanceFail, lastChanceDetail);
      }
      // Prefer honest timeout when invent aborted and search also missed —
      // previously this looked identical to ai_empty in the UI.
      if (inventOutcome.timedOut || lastChanceTimedOut) {
        return aiFail("ai_timeout");
      }
      if (inventOutcome.failReason) {
        return aiFail(inventOutcome.failReason, inventOutcome.failDetail);
      }
      return aiFail("ai_empty");
    }

    const ideas = shapeIdeasForQuery(merged, parsed, shapeOpts);
    if (!ideas.length) {
      return aiFail("ai_empty");
    }
    const shoppable = searched.length;
    return {
      type: "ok",
      result: await withFirstPageVerify(
        {
          status: "results",
          ideas,
          parsed,
          provider: "ai",
          moreAvailable: true,
          note: shoppable
            ? `Found ${shoppable} shoppable product page${shoppable === 1 ? "" : "s"}; filled remaining slots with concrete ideas.`
            : "Personalized ideas for this request (product pages were scarce — concrete fill-ins included).",
        },
        {
          budgetMs: msUntilPipelineDeadline(pipelineStartedAt),
          onPartial: options?.onPartial,
        },
      ),
    };
  } catch (error) {
    console.error("AI gift search error", error);
    const info = failInfoFromError(error);
    return aiFail(info.reason, info.detail);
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
  return aiUnavailableResult(query, attempt.reason, {
    ...extras,
    ...(attempt.detail ? { unavailableDetail: attempt.detail } : {}),
  });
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
    return withFirstPageVerify(
      {
        ...matched,
        ideas: ranked,
        status: "results",
        moreAvailable: true,
      },
      { onPartial: options?.onPartial },
    );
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
    const modifiers = sanitizeModifiers(options?.modifiers);
    const trimmedBase = query.trim();
    // Steers accumulate on the base brief / person profile — never replace it.
    const trimmed = mergeSearchQuery(trimmedBase, modifiers);
    const expanding = options?.expand === true;
    const searchOptions: GiftSearchOptions | undefined = modifiers.length
      ? { ...options, modifiers }
      : options;

    if (similarTo) {
      // Similar search always returns ideas or an honest AI failure
      // (never clarifying prompts; never silent starter-catalog primary).
      const contextQuery = trimmed || similarTo.name;
      return await resolveAiOrSample(
        contextQuery,
        {
          ...searchOptions,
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
    // Evaluate ambiguity on the base brief so steers don't fake specificity.
    if (!expanding && !options?.forceResults) {
      const parsedEarly = parseGiftQuery(trimmedBase || trimmed);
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
    const forcedOptions: GiftSearchOptions | undefined = expanding
      ? { ...searchOptions, forceResults: true, expand: true }
      : searchOptions;

    return await resolveAiOrSample(trimmed, forcedOptions);
  },
};
