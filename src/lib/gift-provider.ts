import { resolveBuyLink } from "./buy-links";
import { sanitizeImageUrl } from "./image-urls";
import { matchSampleCatalog, matchSimilarSampleCatalog } from "./match-gifts";
import { RESULT_POOL_SIZE } from "./pagination";
import { parseGiftQuery } from "./parse-query";
import { filterOutSeedMatches } from "./similar";
import {
  buildClarifyingQuestions,
  clarificationNote,
  isQuerySpecificEnough,
} from "./specificity";
import type {
  GiftSearchOptions,
  GiftSearchProvider,
  GiftSearchResult,
  SimilarGiftSeed,
} from "./types";

/**
 * Pluggable gift search.
 *
 * Prefer Grok (xAI) when GIFTGURU_AI_API_KEY is set. Sample catalog is the fallback.
 * Both paths can return clarifying questions when the request is too generic.
 * “Find similar” skips clarification and excludes the seed item by title/id/product.
 * Override base URL / model with GIFTGURU_AI_BASE_URL and GIFTGURU_AI_MODEL.
 */

type AiIdea = {
  id?: string;
  name?: string;
  whyItFits?: string;
  priceApprox?: number;
  category?: string;
  matchScore?: number;
  url?: string;
  storeName?: string;
  imageUrl?: string;
};

type AiPayload = {
  status?: string;
  clarifyingQuestions?: unknown;
  ideas?: AiIdea[];
};

function normalizeQuestions(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((q): q is string => typeof q === "string")
    .map((q) => q.trim())
    .filter((q) => q.length > 8 && q.length < 220)
    .slice(0, 4);
}

function mapIdeas(ideas: AiIdea[]): GiftSearchResult["ideas"] {
  return ideas.slice(0, RESULT_POOL_SIZE).map((idea, index) => {
    const name = idea.name || `Gift idea ${index + 1}`;
    const buy = resolveBuyLink({
      name,
      url: idea.url,
      storeName: idea.storeName,
    });
    return {
      id: idea.id || `ai-${index}`,
      name,
      whyItFits: idea.whyItFits || "A thoughtful match for this request.",
      priceApprox: Number(idea.priceApprox) || 0,
      category: idea.category || "Gift",
      matchScore: Number(idea.matchScore) || 80 - index,
      url: buy?.url ?? null,
      storeName: buy?.storeName ?? null,
      imageUrl: sanitizeImageUrl(idea.imageUrl),
    };
  });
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
        temperature: similarTo ? 0.5 : 0.45,
        max_tokens: 8000,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content: similarTo
              ? [
                  "You find gift alternatives that are closely related to a selected item.",
                  'Respond with JSON only in this shape: {"status":"results","clarifyingQuestions":[],"ideas":[{"id":"slug","name":"...","whyItFits":"...","priceApprox":123,"category":"...","matchScore":0-100,"url":"https://...","storeName":"Store","imageUrl":"https://..."}]}',
                  `Always set status to "results" and leave clarifyingQuestions empty. Return about ${RESULT_POOL_SIZE} concrete, varied alternatives.`,
                  "Similarity rules: stay close in category, style, intended use, and price band when the seed price is known. Prefer neighboring brands/materials/finishes over unrelated categories.",
                  "CRITICAL: Never return the exact same item. Exclude anything with the same product title/name (including trivial rewordings) or the same product identity/URL as the seed. Every idea must be a different product someone could buy instead.",
                  "For each idea, whyItFits should briefly say how it relates to the seed (and the original shopper request when provided). url MUST be a concrete https product-detail page (PDP / SKU) on an official brand site or major retailer — examples: amazon.com/dp/ASIN, nordstrom.com/s/slug/id, target.com/p/.../A-..., sephora.com/product/..., brand.com/products/.... NEVER return retailer search/results URLs (amazon.com/s?k=..., etsy.com/search, nordstrom.com/sr?keyword=, target.com/s?searchTerm=, google shopping, etc.). If you are not confident a specific product page exists, omit url and storeName entirely rather than inventing a search link or fake PDP. Include storeName only when url is a real product page. For imageUrl, include a real https product photo URL when possible; omit rather than invent a broken host.",
                ].join(" ")
              : [
                  "You personalize gift ideas for a real person described in the request.",
                  'Respond with JSON only in this shape: {"status":"results"|"needs_clarification","clarifyingQuestions":["..."],"ideas":[{"id":"slug","name":"...","whyItFits":"...","priceApprox":123,"category":"...","matchScore":0-100,"url":"https://...","storeName":"Store","imageUrl":"https://..."}]}',
                  forceResults
                    ? `The user asked to see gift ideas now. Set status to "results" and return ${RESULT_POOL_SIZE} concrete, varied ideas even if the request is thin (aim for a full browseable list — about ${RESULT_POOL_SIZE} items across categories and price points). Prefer broadly thoughtful gifts for the recipient when details are sparse; still keep whyItFits honest about limited info. Leave clarifyingQuestions empty.`
                    : [
                        'If the request is too generic to personalize (example: "gift for my mom" with little else), set status to "needs_clarification", return 2-4 short thoughtful clarifyingQuestions (interests/hobbies, budget, occasion/timing, style practical-vs-special, avoidances), and set ideas to []. Do not invent vague gift lists.',
                        `If the request is specific enough (tastes/hobbies, budget, occasion, or a rich description of the person), set status to "results", leave clarifyingQuestions empty or omitted, and give about ${RESULT_POOL_SIZE} concrete, varied gift ideas with approximate USD prices tailored to that person. Cover a range of categories and price points so the shopper can browse multiple pages; avoid near-duplicates.`,
                      ].join(" "),
                  "For each idea, whyItFits must reference something specific from the request when available. url MUST be a concrete https product-detail page (PDP / SKU) on an official brand site or major retailer (Amazon /dp/, Nordstrom /s/slug/id, Sephora /product/, Target /p/, brand.com/products/, etc.). NEVER use retailer search URLs (amazon.com/s?k=..., etsy.com/search?q=..., nordstrom.com/sr?keyword=, target.com/s?searchTerm=, google.com/search, shopping.google.com, etc.). If unsure a specific product page exists, omit url and storeName — never invent fake PDPs or fall back to search. Include storeName only with a real product url. For imageUrl, when possible include a real https product photo URL from a known CDN; omit imageUrl rather than inventing a broken host.",
                ].join(" "),
          },
          {
            role: "user",
            content: similarTo
              ? `Find gifts similar to this selected item (but not the same item):\n${JSON.stringify(
                  similarTo,
                )}\nOriginal gift request context: ${query || "(none)"}\nParsed hints: ${JSON.stringify(
                  parsed,
                )}`
              : `Gift request: ${query}\nParsed hints: ${JSON.stringify(parsed)}\nLocal specificity hint: ${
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
      const ideas = filterOutSeedMatches(mapIdeas(json.ideas), similarTo);
      if (!ideas.length) return null;
      return {
        status: "results",
        ideas,
        parsed,
        provider: "ai",
        similarTo: { id: similarTo.id, name: similarTo.name },
        note: `Similar picks to “${similarTo.name}”.`,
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

    return {
      status: "results",
      ideas: mapIdeas(json.ideas),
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
