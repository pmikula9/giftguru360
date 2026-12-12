/** Validate purchase URLs; accept product detail pages only (never search results). */

const BLOCKED_SCHEMES = /^(javascript|data|vbscript|file|about):/i;

export type BuyLink = {
  url: string;
  storeName: string;
};

/**
 * Detect retailer/search-engine “results” URLs that are not a specific product page.
 * Prefer rejecting a link over presenting a search page as if it were the product.
 */
export function isSearchStyleUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./i, "").toLowerCase();
    const path = parsed.pathname.toLowerCase().replace(/\/+$/, "") || "/";
    const params = parsed.searchParams;

    // Google Shopping / generic Google search
    if (
      host === "google.com" ||
      host.endsWith(".google.com") ||
      host === "shopping.google.com"
    ) {
      return true;
    }

    // Amazon search: /s?k=… (product pages use /dp/ or /gp/product/)
    if (host === "amazon.com" || host.endsWith(".amazon.com")) {
      if (path === "/s" || path.startsWith("/s/") || path.includes("/s/ref")) {
        return true;
      }
      if (params.has("k") && (path === "/" || path === "/s")) return true;
      if (path.includes("/s") && (params.has("k") || params.has("field-keywords"))) {
        return true;
      }
    }

    // Etsy / eBay search (listing PDPs are /listing/… — leave those alone)
    if (host === "etsy.com" || host.endsWith(".etsy.com")) {
      if (path.startsWith("/search") || path.includes("/market/")) return true;
    }
    if (host === "ebay.com" || host.endsWith(".ebay.com")) {
      if (path.startsWith("/sch/") || path.includes("/search")) return true;
    }

    // Nordstrom search is /sr?keyword=… (PDP paths look like /s/slug/id)
    if (host === "nordstrom.com" || host.endsWith(".nordstrom.com")) {
      if (path === "/sr" || path.startsWith("/sr/")) return true;
      if (path.startsWith("/browse") && params.has("keyword")) return true;
    }

    // Target search
    if (host === "target.com" || host.endsWith(".target.com")) {
      if (path === "/s" || path.startsWith("/s/") || params.has("searchTerm")) {
        return true;
      }
    }

    // Sephora / Macy's / Saks / Walmart / Best Buy / REI search patterns
    if (host === "sephora.com" || host.endsWith(".sephora.com")) {
      if (path.startsWith("/search") || params.has("keyword")) return true;
    }
    if (host === "macys.com" || host.endsWith(".macys.com")) {
      if (path.startsWith("/shop/search") || path.includes("/search")) return true;
    }
    if (host === "walmart.com" || host.endsWith(".walmart.com")) {
      if (path.startsWith("/search") || params.has("query")) return true;
    }
    if (host === "bestbuy.com" || host.endsWith(".bestbuy.com")) {
      if (path.startsWith("/site/searchpage") || path.includes("/search")) return true;
    }
    if (host === "rei.com" || host.endsWith(".rei.com")) {
      if (path.startsWith("/search") || params.has("q")) return true;
    }

    // Williams Sonoma / Pottery Barn / Crate & Barrel search
    if (
      host === "williams-sonoma.com" ||
      host === "potterybarn.com" ||
      host === "crateandbarrel.com" ||
      host.endsWith(".williams-sonoma.com")
    ) {
      if (path.startsWith("/search") || path.includes("/search/results")) return true;
    }

    // Airbnb experience/search listings (not a specific bookable product page)
    if (host === "airbnb.com" || host.endsWith(".airbnb.com")) {
      if (path.startsWith("/s/") || params.has("query")) return true;
    }

    // Category / browse listing pages (not a single SKU)
    if (
      path.startsWith("/browse") ||
      path.startsWith("/shop/men") ||
      path.startsWith("/shop/women") ||
      path.startsWith("/shop/home") ||
      /\/collections\/[^/]+$/.test(path)
    ) {
      // Allow deeper product paths under /shop/…/product-slug when a 4th segment exists
      const segments = path.split("/").filter(Boolean);
      if (path.startsWith("/browse")) return true;
      if (path.startsWith("/shop/") && segments.length <= 3) return true;
      if (/\/collections\/[^/]+$/.test(path)) return true;
    }

    // Generic path / query heuristics for other retailers
    if (
      path === "/search" ||
      path.startsWith("/search/") ||
      path.startsWith("/search?") ||
      path.includes("/search/results") ||
      path.endsWith("/search")
    ) {
      return true;
    }

    // Bare “search elsewhere” query strings on storefront roots
    if (
      (path === "/" || path === "") &&
      (params.has("k") ||
        params.has("q") ||
        params.has("query") ||
        params.has("keyword") ||
        params.has("searchTerm") ||
        params.has("words"))
    ) {
      return true;
    }

    return false;
  } catch {
    return true;
  }
}

/**
 * Accept only well-formed http(s) product-detail URLs with a real hostname.
 * Rejects unsafe schemes and retailer/search-engine results pages.
 */
export function sanitizeBuyUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || BLOCKED_SCHEMES.test(trimmed)) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    if (!parsed.hostname || !parsed.hostname.includes(".")) return null;
    parsed.username = "";
    parsed.password = "";
    const cleaned = parsed.toString();
    if (isSearchStyleUrl(cleaned)) return null;
    return cleaned;
  } catch {
    return null;
  }
}

/** Infer a short store label from a product URL hostname. */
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
      "royalcopenhagen.com": "Royal Copenhagen",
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
      "quince.com": "Quince",
      "wedgwood.com": "Wedgwood",
      "bushnell.com": "Bushnell",
      "lego.com": "LEGO",
      "chemexcoffeemaker.com": "CHEMEX",
    };
    if (known[host]) return known[host];
    const brand = host.split(".")[0];
    if (!brand) return null;
    return brand.charAt(0).toUpperCase() + brand.slice(1);
  } catch {
    return null;
  }
}

/**
 * Resolve a concrete product-page buy link, or null when none is available.
 * Never invents retailer search URLs — callers should hide Buy when this returns null.
 */
export function resolveBuyLink(input: {
  name: string;
  url?: unknown;
  storeName?: unknown;
}): BuyLink | null {
  const sanitized = sanitizeBuyUrl(input.url);
  if (!sanitized) return null;

  const fromAi =
    typeof input.storeName === "string" && input.storeName.trim()
      ? input.storeName.trim().slice(0, 60)
      : null;

  return {
    url: sanitized,
    storeName: fromAi || storeNameFromUrl(sanitized) || "Shop",
  };
}
