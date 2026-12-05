import { resolveBuyLink } from "./buy-links";
import { sanitizeImageUrl } from "./image-urls";
import { matchSampleCatalog } from "./match-gifts";
import { parseGiftQuery } from "./parse-query";
import type { GiftSearchProvider, GiftSearchResult } from "./types";

/**
 * Pluggable gift search.
 *
 * V1: curated catalog + local matching (no keys).
 * Later: set GIFTGURU_AI_API_KEY (and optionally GIFTGURU_AI_BASE_URL /
 * GIFTGURU_AI_MODEL) to call a real model. Keep secrets server-side only.
 */
async function searchWithAi(query: string): Promise<GiftSearchResult | null> {
  const apiKey = process.env.GIFTGURU_AI_API_KEY;
  if (!apiKey) return null;

  const baseUrl = (process.env.GIFTGURU_AI_BASE_URL || "https://api.openai.com/v1").replace(
    /\/$/,
    "",
  );
  const model = process.env.GIFTGURU_AI_MODEL || "gpt-4o-mini";
  const parsed = parseGiftQuery(query);

  try {
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        temperature: 0.4,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              'Return JSON: {"ideas":[{"id":"slug","name":"...","whyItFits":"...","priceApprox":123,"category":"...","matchScore":0-100,"url":"https://...","storeName":"Store","imageUrl":"https://..."}]}. Give 4-6 concrete gift ideas with approximate USD prices. For each idea, url MUST be a real https product page on an official brand site or major retailer (Amazon, Nordstrom, Sephora, Target, brand.com, etc.) where someone can buy that gift. Prefer specific product pages you are confident exist; if unsure of an exact SKU page, use a well-formed retailer search URL for that product name (e.g. https://www.amazon.com/s?k=...). Never invent fake or placeholder URLs. Include storeName as the retailer brand. For imageUrl, when possible include a real https product photo URL from a known CDN (brand site, retailer CDN, or images.unsplash.com). Use https only. If you are not confident a photo URL exists, omit imageUrl rather than inventing a broken host.',
          },
          {
            role: "user",
            content: `Gift request: ${query}\nParsed hints: ${JSON.stringify(parsed)}`,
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

    const json = JSON.parse(content) as {
      ideas?: Array<{
        id?: string;
        name?: string;
        whyItFits?: string;
        priceApprox?: number;
        category?: string;
        matchScore?: number;
        url?: string;
        storeName?: string;
        imageUrl?: string;
      }>;
    };

    if (!Array.isArray(json.ideas) || json.ideas.length === 0) return null;

    return {
      ideas: json.ideas.slice(0, 6).map((idea, index) => {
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
          url: buy.url,
          storeName: buy.storeName,
          imageUrl: sanitizeImageUrl(idea.imageUrl),
        };
      }),
      parsed,
      provider: "ai",
    };
  } catch (error) {
    console.error("AI gift search error", error);
    return null;
  }
}

export const giftProvider: GiftSearchProvider = {
  async search(query: string): Promise<GiftSearchResult> {
    const trimmed = query.trim();
    if (!trimmed) {
      return {
        ideas: [],
        parsed: { raw: "", likes: [] },
        provider: "sample",
        note: "Enter a gift request to get ideas.",
      };
    }

    const ai = await searchWithAi(trimmed);
    if (ai) return ai;

    return matchSampleCatalog(parseGiftQuery(trimmed));
  },
};
