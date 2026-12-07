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
  /** Optional taste/angle label from the diversity contract. */
  primaryAngle?: string;
  primaryTaste?: string;
};

/**
 * Map AI ideas onto gift cards without a fixed catalog.
 * Keep the model’s product name/why copy. Attach Buy only when the model
 * supplied a URL that sanitizes as a real product-detail page — never
 * fuzzy-match or backfill from the sample catalog, and never invent search URLs.
 * imageUrl is optional (sanitized or null); missing photos never drop an idea.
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

    const angleRaw =
      (typeof idea.primaryAngle === "string" && idea.primaryAngle.trim()) ||
      (typeof idea.primaryTaste === "string" && idea.primaryTaste.trim()) ||
      "";

    mapped.push({
      id: (typeof idea.id === "string" && idea.id.trim()) || `ai-${index}`,
      name,
      whyItFits:
        (typeof idea.whyItFits === "string" && idea.whyItFits.trim()) ||
        `Search for “${name}” — look for that brand and product type (materials and size notes help narrow results).`,
      priceApprox: Number(idea.priceApprox) > 0 ? Number(idea.priceApprox) : 0,
      category: idea.category || "Gift",
      matchScore: Number(idea.matchScore) || 80 - index,
      url: buy?.url ?? null,
      storeName: buy?.storeName ?? null,
      imageUrl: sanitizeImageUrl(idea.imageUrl) || null,
      primaryAngle: angleRaw ? angleRaw.slice(0, 80) : null,
    });
  }

  return mapped.slice(0, poolSize);
}
