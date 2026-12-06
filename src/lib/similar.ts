import type { GiftResultIdea, SimilarGiftSeed } from "./types";

export type { SimilarGiftSeed };

/** Collapse a gift title for exact-duplicate checks. */
export function normalizeGiftTitle(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(the|a|an|set|of|for|and)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isRetailerSearchUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    const path = parsed.pathname.toLowerCase();
    if (path.includes("/s") || path.includes("/sr") || path.includes("/search")) {
      return true;
    }
    return (
      parsed.searchParams.has("k") ||
      parsed.searchParams.has("keyword") ||
      parsed.searchParams.has("q") ||
      parsed.searchParams.has("query")
    );
  } catch {
    return true;
  }
}

/** Host + path identity for concrete product pages (not search URLs). */
export function normalizeProductIdentity(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (!/^https?:$/i.test(parsed.protocol)) return null;
    if (isRetailerSearchUrl(url)) return null;
    const host = parsed.hostname.replace(/^www\./i, "").toLowerCase();
    const path = parsed.pathname.replace(/\/+$/, "").toLowerCase();
    return `${host}${path}`;
  } catch {
    return null;
  }
}

export function isSameGiftIdentity(
  candidate: { id?: string; name: string; url?: string | null },
  seed: SimilarGiftSeed,
): boolean {
  if (seed.id && candidate.id && seed.id === candidate.id) return true;

  const seedTitle = normalizeGiftTitle(seed.name);
  const candidateTitle = normalizeGiftTitle(candidate.name);
  if (seedTitle && candidateTitle && seedTitle === candidateTitle) return true;

  const seedProduct = normalizeProductIdentity(seed.url);
  const candidateProduct = normalizeProductIdentity(candidate.url ?? undefined);
  if (seedProduct && candidateProduct && seedProduct === candidateProduct) return true;

  return false;
}

export function filterOutSeedMatches(
  ideas: GiftResultIdea[],
  seed: SimilarGiftSeed,
): GiftResultIdea[] {
  return ideas.filter((idea) => !isSameGiftIdentity(idea, seed));
}

/** Soft price band around a known price (±50%, at least ±$25). */
export function priceBand(priceApprox: number | undefined): {
  min: number;
  max: number;
} | null {
  if (priceApprox == null || !Number.isFinite(priceApprox) || priceApprox <= 0) {
    return null;
  }
  const pad = Math.max(priceApprox * 0.5, 25);
  return {
    min: Math.max(0, priceApprox - pad),
    max: priceApprox + pad,
  };
}

export function tokenizeSimilarity(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 2);
}
