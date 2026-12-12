/**
 * Product-detail page (PDP) heuristics + URL keys for search-first keep gates.
 * Modeled on GIFTGURU1: keep a Buy URL only when it looks like a real PDP
 * (and, for web_search results, also appears in the tool's source list).
 */

import { isSearchStyleUrl } from "./buy-links";

const GUIDE_OR_LIST_SEGMENTS =
  /\/(guides?|blogs?|articles?|gift[- ]?guides?|best-of|ideas|wishlist|registry|collections?)(\/|$)/i;

/**
 * Stable key for matching model-returned URLs against web_search sources.
 * Strips tracking noise; collapses Amazon to /dp/ASIN.
 */
export function urlKey(raw: string): string | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    const host = parsed.hostname.replace(/^www\./i, "").toLowerCase();
    if (!host.includes(".")) return null;

    const path = parsed.pathname.replace(/\/+$/, "") || "/";

    if (host === "amazon.com" || host.endsWith(".amazon.com")) {
      const asin = path.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})/i);
      if (asin) return `amazon.com/dp/${asin[1].toUpperCase()}`;
    }

    if (host === "walmart.com" || host.endsWith(".walmart.com")) {
      const ip = path.match(/\/ip\/(?:[^/]+\/)?(\d+)/i);
      if (ip) return `walmart.com/ip/${ip[1]}`;
    }

    if (host === "target.com" || host.endsWith(".target.com")) {
      const tp = path.match(/\/p\/(?:[^/]+\/)?(-\/A-\d+|A-\d+)/i);
      if (tp) return `target.com/p/${tp[1].toLowerCase()}`;
      const alt = path.match(/\/p\/([^/?#]+)/i);
      if (alt) return `target.com/p/${alt[1].toLowerCase()}`;
    }

    return `${host}${path.toLowerCase()}`;
  } catch {
    return null;
  }
}

/**
 * Positive PDP check — stronger than “not a search URL”.
 * Prefer rejecting a guide/blog/category page over treating it as Buy.
 */
export function isProductPage(raw: string): boolean {
  const trimmed = (raw || "").trim();
  if (!trimmed) return false;
  if (isSearchStyleUrl(trimmed)) return false;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    const host = parsed.hostname.replace(/^www\./i, "").toLowerCase();
    const path = parsed.pathname || "/";
    const pathLower = path.toLowerCase();

    if (GUIDE_OR_LIST_SEGMENTS.test(pathLower)) {
      // Allow only when a clear product segment also appears (rare).
      if (!/\/(dp|gp\/product|ip|listing|itm|products?)\b/i.test(pathLower)) {
        return false;
      }
    }

    if (host === "amazon.com" || host.endsWith(".amazon.com")) {
      return /\/(?:dp|gp\/product)\/[A-Z0-9]{10}/i.test(path);
    }

    if (host === "walmart.com" || host.endsWith(".walmart.com")) {
      return /\/ip\//i.test(path);
    }

    if (host === "target.com" || host.endsWith(".target.com")) {
      return /\/p\//i.test(path) || /\/-\/A-\d+/i.test(path);
    }

    if (host === "bestbuy.com" || host.endsWith(".bestbuy.com")) {
      return /\/site\/[^/]+\/[^/]+\/\d+\.p/i.test(path) || parsed.searchParams.has("skuId");
    }

    if (host === "etsy.com" || host.endsWith(".etsy.com")) {
      return /\/listing\/\d+/i.test(path);
    }

    if (host === "ebay.com" || host.endsWith(".ebay.com")) {
      return /\/itm\//i.test(path);
    }

    if (host === "homedepot.com" || host.endsWith(".homedepot.com")) {
      return /\/p\//i.test(path);
    }

    if (host === "lowes.com" || host.endsWith(".lowes.com")) {
      return /\/pd\//i.test(path);
    }

    if (host === "nordstrom.com" || host.endsWith(".nordstrom.com")) {
      // /s/slug/numeric-id
      return /\/s\/[^/]+\/\d+/i.test(path);
    }

    if (host === "sephora.com" || host.endsWith(".sephora.com")) {
      return /\/product\//i.test(path);
    }

    if (host === "macys.com" || host.endsWith(".macys.com")) {
      return /\/shop\/product\//i.test(path) || /ID=/.test(parsed.search);
    }

    if (host === "williams-sonoma.com" || host.endsWith(".williams-sonoma.com")) {
      return /\/products\//i.test(path);
    }

    if (host === "crateandbarrel.com" || host.endsWith(".crateandbarrel.com")) {
      return /\/[a-z0-9-]+\/s\d+/i.test(path) || /\/products?\//i.test(path);
    }

    if (
      host === "royalcopenhagen.com" ||
      host.endsWith(".royalcopenhagen.com")
    ) {
      // Brand PDPs are often /us/en/.../product-slug or /products/...
      const segments = pathLower.split("/").filter(Boolean);
      if (/\/products?\//i.test(path)) return true;
      if (
        segments.length >= 3 &&
        /(plate|bowl|cup|mug|teapot|vase|dish|saucer|fluted)/i.test(pathLower)
      ) {
        return true;
      }
    }

    // Generic retailer PDP patterns: /product(s)/slug with enough path depth.
    if (/\/products?\/[^/]+/i.test(path)) {
      const segments = pathLower.split("/").filter(Boolean);
      if (segments.length >= 2) return true;
    }

    // Brand / specialty sites: deep product-ish paths (not /search or /collections alone).
    {
      const segments = pathLower.split("/").filter(Boolean);
      if (
        segments.length >= 3 &&
        !GUIDE_OR_LIST_SEGMENTS.test(`/${segments[0]}/`) &&
        /(plate|bowl|scarf|sweater|watch|glove|bag|serum|perfume|teapot|mug)/i.test(
          pathLower,
        )
      ) {
        return true;
      }
    }

    // Some brand sites use /dp/ASIN-style paths.
    if (/\/dp\/[A-Z0-9]{8,}/i.test(path)) return true;

    return false;
  } catch {
    return false;
  }
}

/** True when the URL key appears in the allowed web_search source set. */
export function urlInSearchSources(
  rawUrl: string,
  allowedSourceKeys: Set<string>,
): boolean {
  const key = urlKey(rawUrl);
  if (!key || !allowedSourceKeys.size) return false;
  if (allowedSourceKeys.has(key)) return true;

  // Soft fallback: source may be a longer Amazon URL we collapsed differently.
  for (const sourceKey of allowedSourceKeys) {
    if (key === sourceKey) return true;
    if (key.includes(sourceKey) || sourceKey.includes(key)) {
      // Only treat as match when both look like the same retailer PDP stem.
      const a = key.split("/").slice(0, 3).join("/");
      const b = sourceKey.split("/").slice(0, 3).join("/");
      if (a && a === b) return true;
    }
  }
  return false;
}
