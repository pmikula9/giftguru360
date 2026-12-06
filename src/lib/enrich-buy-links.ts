import { resolveBuyLink } from "./buy-links";
import { sanitizeImageUrl } from "./image-urls";
import type { GiftResultIdea } from "./types";

export type AiIdeaInput = {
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

/**
 * Map AI ideas onto gift cards without a fixed catalog.
 * Keep the model’s product name/why copy. Attach Buy only when the model
 * supplied a URL that sanitizes as a real product-detail page — never
 * fuzzy-match or backfill from the sample catalog, and never invent search URLs.
 */
export function mapIdeasWithReliableBuyLinks(
  ideas: AiIdeaInput[],
  poolSize: number,
): GiftResultIdea[] {
  const mapped: GiftResultIdea[] = [];

  for (const [index, idea] of ideas.entries()) {
    if (mapped.length >= poolSize) break;

    const name = (idea.name || "").trim() || `Gift idea ${index + 1}`;
    const buy = resolveBuyLink({
      name,
      url: idea.url,
      storeName: idea.storeName,
    });

    mapped.push({
      id: (typeof idea.id === "string" && idea.id.trim()) || `ai-${index}`,
      name,
      whyItFits: idea.whyItFits || "A thoughtful match for this request.",
      priceApprox: Number(idea.priceApprox) > 0 ? Number(idea.priceApprox) : 0,
      category: idea.category || "Gift",
      matchScore: Number(idea.matchScore) || 80 - index,
      url: buy?.url ?? null,
      storeName: buy?.storeName ?? null,
      imageUrl: sanitizeImageUrl(idea.imageUrl) || null,
    });
  }

  return mapped.slice(0, poolSize);
}

/** Share of ideas that have a concrete Buy URL (0–1). */
export function buyLinkCoverage(ideas: GiftResultIdea[]): number {
  if (!ideas.length) return 0;
  return ideas.filter((idea) => Boolean(idea.url)).length / ideas.length;
}
