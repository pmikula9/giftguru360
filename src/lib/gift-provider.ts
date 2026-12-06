import { anglesFromQuery } from "./diversity";
import { mapIdeasWithReliableBuyLinks, type AiIdeaInput } from "./enrich-buy-links";
import { matchSampleCatalog, matchSimilarSampleCatalog } from "./match-gifts";
import { RESULT_POOL_SIZE } from "./pagination";
import { parseGiftQuery } from "./parse-query";
import {
  buildPersonalizationBrief,
  formatBriefForPrompt,
  shapeIdeasForQuery,
  type PersonalizationBrief,
} from "./personalize";
import {
  buildSimilarSeedBrief,
  filterOutSeedMatches,
  filterToSameGenre,
  resolveGenreSignature,
} from "./similar";
import {
  buildClarifyingQuestions,
  clarificationNote,
  isQuerySpecificEnough,
} from "./specificity";
import type {
  GiftSearchOptions,
  GiftSearchProvider,
  GiftSearchResult,
  ParsedGiftQuery,
  SimilarGiftSeed,
} from "./types";

/**
 * Pluggable gift search.
 *
 * Prefer Grok (xAI) when GIFTGURU_AI_API_KEY is set. The AI invents unique gift
 * ideas from the shopper’s inputs — no fixed catalog allowlist. Sample catalog
 * is only a fallback when AI is missing or fails. Ideas always stay in results
 * even when Buy/PDP is missing; Buy hides only when there is no validated PDP
 * (never search URLs). “Find similar” seeds from the idea’s title / whyItFits /
 * category / price band — a product page is not required — skips clarification,
 * and excludes the seed by title/id/product. Both paths can return clarifying
 * questions when the request is too generic.
 * Override base URL / model with GIFTGURU_AI_BASE_URL and GIFTGURU_AI_MODEL.
 */

type AiPayload = {
  status?: string;
  clarifyingQuestions?: unknown;
  ideas?: AiIdeaInput[];
};

function normalizeQuestions(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((q): q is string => typeof q === "string")
    .map((q) => q.trim())
    .filter((q) => q.length > 8 && q.length < 220)
    .slice(0, 4);
}

function mapIdeas(ideas: AiIdeaInput[]): GiftSearchResult["ideas"] {
  return mapIdeasWithReliableBuyLinks(ideas, RESULT_POOL_SIZE);
}

const BUY_LINK_RULES = [
  "Buy links are optional. Only include url when you know a real retailer product-detail page (PDP) for that exact product.",
  "Never invent, guess, or fabricate URLs. If unsure, omit url and storeName — the UI will hide Buy, but the idea card must still be returned.",
  "Never drop, skip, or withhold an idea because a product page is missing or weak — always keep the idea.",
  "Never use amazon.com/s?k=, etsy.com/search, nordstrom.com/sr, target.com/s?searchTerm=, google shopping, or any search/results URL.",
  "Do not map ideas onto a fixed catalog or reuse the same small set of SKUs across different shoppers.",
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
  "In the first ~10 ideas, include at least one idea primarily for each listed angle.",
  "Do not return near-duplicates: same brand + same product type, or titles that only differ by color/size/adjective.",
  "Prefer distinct product types within an angle (wrap ≠ sweater ≠ scarf) before repeating a type.",
  'Add field "primaryAngle" on each idea: a short label copied from the shopper\'s tastes or a clear adjacent fit.',
].join(" ");

const IDEA_JSON_FIELDS =
  '{"id":"slug","name":"...","whyItFits":"...","priceApprox":123,"category":"...","matchScore":0-100,"primaryAngle":"taste-or-angle","imageUrl":"https://...","url":"https://optional-pdp","storeName":"Optional Store"}';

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
    "Cover every listed angle in the first ~10 ideas when possible; avoid collapsing the whole list into one angle.",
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
      typeof raw.whyItFits === "string" ? raw.whyItFits.trim().slice(0, 400) : undefined,
    url: typeof raw.url === "string" ? raw.url.trim().slice(0, 500) : undefined,
  };
}

async function searchWithAi(
  query: string,
  options?: GiftSearchOptions,
): Promise<GiftSearchResult | null> {
  const apiKey = process.env.GIFTGURU_AI_API_KEY;
  if (!apiKey) return null;

  const baseUrl = (process.env.GIFTGURU_AI_BASE_URL || "https://api.x.ai/v1").replace(
    /\/$/,
    "",
  );
  const model = process.env.GIFTGURU_AI_MODEL || "grok-4.7";
  const parsed = parseGiftQuery(query);
  const brief = buildPersonalizationBrief(parsed);
  const forceResults = options?.forceResults === true;
  const similarTo = normalizeSeed(options?.similarTo);

  try {
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        // Slightly higher temperature so repeated searches with the same
        // inputs still feel varied while staying on-brief.
        temperature: similarTo ? 0.65 : 0.72,
        max_tokens: 8000,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content: similarTo
              ? [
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
                  UNIQUENESS_RULES,
                  PERSONALIZATION_RULES,
                  BUY_LINK_RULES,
                ].join("\n")
              : [
                  "You invent personalized gift ideas for a real person described in the request. Specific beats generic — use every useful detail the shopper typed.",
                  `Respond with JSON only in this shape: {"status":"results"|"needs_clarification","clarifyingQuestions":["..."],"ideas":[${IDEA_JSON_FIELDS}]}`,
                  forceResults
                    ? `The user asked to see gift ideas now. Set status to "results" and return ${RESULT_POOL_SIZE} concrete, varied ideas even if the request is thin (aim for a full browseable list — about ${RESULT_POOL_SIZE} items across categories and price points). Prefer gifts that still respect any details present; keep whyItFits honest about limited info and never invent fake tastes. Leave clarifyingQuestions empty.`
                    : [
                        'If the request is too generic to personalize (example: "gift for my mom" with little else), set status to "needs_clarification", return 2-4 short thoughtful clarifyingQuestions (interests/hobbies, budget, occasion/timing, style practical-vs-special, avoidances), and set ideas to []. Do not invent vague gift lists.',
                        `If the request is specific enough (tastes/hobbies, budget, occasion, or a rich description of the person), set status to "results", leave clarifyingQuestions empty or omitted, and give about ${RESULT_POOL_SIZE} concrete gift ideas with approximate USD prices tightly tailored to that person. Cover a range of categories and price points only among ideas that still honor the brief; avoid near-duplicates and one-size-fits-all fillers.`,
                      ].join(" "),
                  UNIQUENESS_RULES,
                  PERSONALIZATION_RULES,
                  DIVERSITY_CONTRACT,
                  BUY_LINK_RULES,
                ].join("\n"),
          },
          {
            role: "user",
            content: similarTo
              ? `Find gifts similar to this selected idea (but not the same item).\n${buildSimilarSeedBrief(
                  similarTo,
                )}\nSeed JSON: ${JSON.stringify(
                  similarTo,
                )}\nOriginal gift request context: ${query || "(none)"}\nParsed hints: ${JSON.stringify(
                  parsed,
                )}\n${formatBriefForPrompt(brief)}\n${formatAnglesForPrompt(parsed, brief)}`
              : `Gift request: ${query}\nParsed hints: ${JSON.stringify(parsed)}\n${formatBriefForPrompt(
                  brief,
                )}\n${formatAnglesForPrompt(parsed, brief)}\nLocal specificity hint: ${
                  isQuerySpecificEnough(parsed) ? "likely_specific" : "likely_generic"
                }\nforceResults: ${forceResults}`,
          },
        ],
      }),
    });

    if (!response.ok) {
      console.error("AI gift search failed", response.status);
      return null;
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content;
    if (!content) return null;

    const json = JSON.parse(content) as AiPayload;

    if (similarTo) {
      if (!Array.isArray(json.ideas) || json.ideas.length === 0) return null;
      const ideas = shapeIdeasForQuery(
        filterToSameGenre(
          filterOutSeedMatches(mapIdeas(json.ideas), similarTo),
          similarTo,
        ),
        parsed,
      );
      if (!ideas.length) return null;
      const lane =
        resolveGenreSignature(similarTo).productType ||
        similarTo.category ||
        "nearby";
      return {
        status: "results",
        ideas,
        parsed,
        provider: "ai",
        similarTo: { id: similarTo.id, name: similarTo.name },
        note: `Similar ${lane} picks to “${similarTo.name}”.`,
      };
    }

    const questions = normalizeQuestions(json.clarifyingQuestions);
    const wantsClarify =
      !forceResults &&
      (json.status === "needs_clarification" ||
        (questions.length >= 2 && (!Array.isArray(json.ideas) || json.ideas.length === 0)));

    if (wantsClarify) {
      const prompts =
        questions.length >= 2 ? questions : buildClarifyingQuestions(parsed);
      return {
        status: "needs_clarification",
        ideas: [],
        parsed,
        provider: "ai",
        clarifyingQuestions: prompts.slice(0, 4),
        note: clarificationNote(parsed),
      };
    }

    if (!Array.isArray(json.ideas) || json.ideas.length === 0) {
      // AI returned neither usable ideas nor questions — fall through to sample.
      return null;
    }

    const ideas = shapeIdeasForQuery(mapIdeas(json.ideas), parsed);

    return {
      status: "results",
      ideas,
      parsed,
      provider: "ai",
    };
  } catch (error) {
    console.error("AI gift search error", error);
    return null;
  }
}

function searchSample(query: string, options?: GiftSearchOptions): GiftSearchResult {
  const parsed = parseGiftQuery(query);
  const similarTo = normalizeSeed(options?.similarTo);

  if (similarTo) {
    return matchSimilarSampleCatalog(similarTo, parsed);
  }

  if (!options?.forceResults && !isQuerySpecificEnough(parsed)) {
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
  return {
    ...matched,
    status: "results",
  };
}

export const giftProvider: GiftSearchProvider = {
  async search(query: string, options?: GiftSearchOptions): Promise<GiftSearchResult> {
    const similarTo = normalizeSeed(options?.similarTo);
    const trimmed = query.trim();

    if (similarTo) {
      // Similar search always returns ideas (never clarifying prompts).
      const contextQuery = trimmed || similarTo.name;
      const ai = await searchWithAi(contextQuery, { ...options, similarTo });
      if (ai) return ai;
      return searchSample(contextQuery, { ...options, similarTo });
    }

    if (!trimmed) {
      return {
        status: "needs_clarification",
        ideas: [],
        parsed: { raw: "", likes: [] },
        provider: "sample",
        clarifyingQuestions: buildClarifyingQuestions({ raw: "", likes: [] }),
        note: "Enter a gift request to get ideas.",
      };
    }

    const ai = await searchWithAi(trimmed, options);
    if (ai) return ai;

    return searchSample(trimmed, options);
  },
};
