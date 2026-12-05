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
              'Return JSON: {"ideas":[{"id":"slug","name":"...","whyItFits":"...","priceApprox":123,"category":"...","matchScore":0-100}]}. Give 4-6 concrete gift ideas with approximate USD prices.',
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
      ideas?: GiftSearchResult["ideas"];
    };

    if (!Array.isArray(json.ideas) || json.ideas.length === 0) return null;

    return {
      ideas: json.ideas.slice(0, 6).map((idea, index) => ({
        id: idea.id || `ai-${index}`,
        name: idea.name,
        whyItFits: idea.whyItFits,
        priceApprox: Number(idea.priceApprox) || 0,
        category: idea.category || "Gift",
        matchScore: Number(idea.matchScore) || 80 - index,
      })),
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
