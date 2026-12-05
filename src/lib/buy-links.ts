/** Validate and sanitize purchase URLs; build safe retailer search fallbacks. */

const BLOCKED_SCHEMES = /^(javascript|data|vbscript|file|about):/i;

export type BuyLink = {
  url: string;
  storeName: string;
};

/**
 * Accept only well-formed http(s) URLs with a real hostname.
 * Rejects javascript:/data: and other unsafe schemes.
 */
export function sanitizeBuyUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || BLOCKED_SCHEMES.test(trimmed)) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    if (!parsed.hostname || !parsed.hostname.includes(".")) return null;
    // Strip credentials if somehow present
    parsed.username = "";
    parsed.password = "";
    return parsed.toString();
  } catch {
    return null;
  }
}

/** Infer a short store label from a product/search URL hostname. */
export function storeNameFromUrl(url: string): string | null {
  try {
    const host = new URL(url).hostname.replace(/^www\./, "").toLowerCase();
    const known: Record<string, string> = {
      "amazon.com": "Amazon",
      "nordstrom.com": "Nordstrom",
      "sephora.com": "Sephora",
      "target.com": "Target",
      "spafinder.com": "SpaFinder",
      "nomos-glashuette.com": "NOMOS",
      "airbnb.com": "Airbnb",
      "instax.com": "instax",
      "wsjwine.com": "WSJ Wine",
      "bluenile.com": "Blue Nile",
      "etsy.com": "Etsy",
      "bose.com": "Bose",
      "sony.com": "Sony",
      "williams-sonoma.com": "Williams Sonoma",
      "hermes.com": "Hermès",
      "apple.com": "Apple",
      "bestbuy.com": "Best Buy",
      "walmart.com": "Walmart",
      "rei.com": "REI",
      "crateandbarrel.com": "Crate & Barrel",
      "potterybarn.com": "Pottery Barn",
      "saksfifthavenue.com": "Saks",
      "neimanmarcus.com": "Neiman Marcus",
      "macys.com": "Macy's",
    };
    if (known[host]) return known[host];
    const brand = host.split(".")[0];
    if (!brand) return null;
    return brand.charAt(0).toUpperCase() + brand.slice(1);
  } catch {
    return null;
  }
}

/** Well-formed Amazon product search — used when no verified product URL exists. */
export function amazonSearchUrl(productName: string): string {
  const q = encodeURIComponent(productName.trim() || "gift");
  return `https://www.amazon.com/s?k=${q}`;
}

export function resolveBuyLink(input: {
  name: string;
  url?: unknown;
  storeName?: unknown;
}): BuyLink {
  const sanitized = sanitizeBuyUrl(input.url);
  if (sanitized) {
    const fromAi =
      typeof input.storeName === "string" && input.storeName.trim()
        ? input.storeName.trim().slice(0, 60)
        : null;
    return {
      url: sanitized,
      storeName: fromAi || storeNameFromUrl(sanitized) || "Shop",
    };
  }

  const fallback = amazonSearchUrl(input.name);
  return {
    url: fallback,
    storeName: "Amazon",
  };
}
