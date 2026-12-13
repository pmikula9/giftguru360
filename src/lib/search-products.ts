/**
 * Search-first gift sourcing (GIFTGURU1-style):
 * Grok Responses + web_search → keep only URLs that appear in search sources
 * AND pass PDP heuristics. Does not invent Buy links.
 *
 * Works without shopping API keys. Soft-fails to [] so invent can fill gaps.
 */

import { noteGrokUsage } from "./api-spend";
import { resolveBuyLink } from "./buy-links";
import { formatTasteMemoryForPrompt } from "./feedback-signals";
import { sanitizeImageUrl } from "./image-urls";
import { RESULT_POOL_SIZE } from "./pagination";
import type { PersonalizationBrief } from "./personalize";
import { formatBriefForPrompt } from "./personalize";
import {
  isProductPage,
  urlInSearchSources,
  urlKey,
} from "./product-pages";
import { normalizeGiftTitle } from "./similar";
import type {
  GiftResultIdea,
  ParsedGiftQuery,
  TasteMemorySignal,
} from "./types";

/**
 * Cap web_search so invent (started in parallel) always has wall-clock room on
 * the published host. Shoppers still see staged progress for longer waits;
 * empty search must not starve invent into "unavailable".
 */
/**
 * Cap web_search so invent (parallel) keeps wall-clock room. Niche queries
 * may use the full window — progress UI covers the wait; Buy verify still runs.
 */
/** Product-page web_search window — prefer finishing over an early miss. */
const SEARCH_TIMEOUT_MS = 60_000;

/** How many shoppable hits to aim for from web_search (invent fills the rest). */
const SEARCH_TARGET_COUNT = 10;

type SearchGiftRaw = {
  name?: string;
  whyItFits?: string;
  priceApprox?: number;
  category?: string;
  matchScore?: number;
  url?: string;
  storeName?: string;
  imageUrl?: string;
  primaryAngle?: string;
};

type ResponsesPayload = {
  output_text?: unknown;
  output?: Array<{
    type?: string;
    content?: Array<{
      type?: string;
      text?: string;
      annotations?: Array<{ type?: string; url?: string }>;
    }>;
    action?: {
      sources?: Array<{ type?: string; url?: string }>;
      type?: string;
    };
    sources?: Array<{ type?: string; url?: string }>;
  }>;
};

function applyAmazonAssociateTag(url: string): string {
  const tag = (process.env.GIFTGURU_AMAZON_ASSOCIATE_TAG || "").trim();
  if (!tag) return url;
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./i, "").toLowerCase();
    if (host !== "amazon.com" && !host.endsWith(".amazon.com")) return url;
    if (!parsed.searchParams.has("tag")) parsed.searchParams.set("tag", tag);
    return parsed.toString();
  } catch {
    return url;
  }
}

function extractResponseText(data: ResponsesPayload): string {
  if (typeof data.output_text === "string" && data.output_text.trim()) {
    return data.output_text;
  }
  const chunks: string[] = [];
  for (const item of data.output || []) {
    if (item.type !== "message") continue;
    for (const part of item.content || []) {
      if (
        (part.type === "output_text" || part.type === "text") &&
        typeof part.text === "string"
      ) {
        chunks.push(part.text);
      }
    }
  }
  return chunks.join("\n").trim();
}

function parseGiftJson(text: string): { gifts?: SearchGiftRaw[]; ideas?: SearchGiftRaw[] } | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed) as { gifts?: SearchGiftRaw[]; ideas?: SearchGiftRaw[] };
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1)) as {
          gifts?: SearchGiftRaw[];
          ideas?: SearchGiftRaw[];
        };
      } catch {
        return null;
      }
    }
    return null;
  }
}

/** Walk tool/web_search payload branches for URL-like fields (not model JSON). */
function walkToolUrls(
  value: unknown,
  add: (raw: unknown) => void,
  depth = 0,
): void {
  if (depth > 8 || value == null) return;
  if (typeof value === "string") {
    if (/^https?:\/\//i.test(value)) add(value);
    return;
  }
  if (Array.isArray(value)) {
    for (const entry of value) walkToolUrls(entry, add, depth + 1);
    return;
  }
  if (typeof value === "object") {
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      if (/url|uri|href|link|source/i.test(key)) add(child);
      // Skip deep walks into huge text blobs.
      if (typeof child === "string" && child.length > 2_000) continue;
      walkToolUrls(child, add, depth + 1);
    }
  }
}

/** Collect every URL the web_search tool reported as a source. */
export function collectSearchSourceKeys(data: ResponsesPayload): Set<string> {
  const keys = new Set<string>();

  const add = (raw: unknown) => {
    if (typeof raw !== "string" || !raw.trim()) return;
    const key = urlKey(raw);
    if (key) keys.add(key);
  };

  for (const item of data.output || []) {
    for (const source of item.action?.sources || []) add(source.url);
    for (const source of item.sources || []) add(source.url);
    for (const part of item.content || []) {
      for (const ann of part.annotations || []) add(ann.url);
    }
    // Tool / web_search items sometimes nest sources under alternate shapes.
    // Do not scrape the final assistant message body (that can hallucinate URLs).
    if (item.type && item.type !== "message") {
      walkToolUrls(item, add);
    }
  }

  return keys;
}

function titleNearMatch(a: string, b: string): boolean {
  const na = normalizeGiftTitle(a);
  const nb = normalizeGiftTitle(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (na.includes(nb) || nb.includes(na)) return true;
  const ta = new Set(na.split(" ").filter((t) => t.length > 2));
  const tb = nb.split(" ").filter((t) => t.length > 2);
  if (ta.size < 2 || tb.length < 2) return false;
  const shared = tb.filter((t) => ta.has(t)).length;
  return shared / Math.min(ta.size, tb.length) >= 0.8;
}

/**
 * Soft check that a PDP URL path echoes distinctive words from the gift name.
 * Catches model mismatches like “Blue Fluted Plain” paired with an Alphabet mug /dp/.
 */
function nameAgreesWithProductUrl(name: string, url: string): boolean {
  try {
    const path = new URL(url).pathname.toLowerCase();
    const tokens = normalizeGiftTitle(name)
      .split(" ")
      .map((t) => t.trim())
      .filter(
        (t) =>
          t.length > 3 &&
          !/^(with|from|that|this|into|over|under|gift|set)$/.test(t),
      );
    if (tokens.length < 3) return true;

    // Collection / line words in the title must show up in the PDP path
    // (blocks “Blue Fluted Plain” paired with an Alphabet mug /dp/).
    const lineHints = [
      "fluted",
      "plain",
      "mega",
      "flora",
      "princess",
      "renaissance",
      "florentine",
      "alphabet",
    ];
    const namedLines = tokens.filter((t) => lineHints.includes(t));
    if (namedLines.length && !namedLines.some((t) => path.includes(t))) {
      return false;
    }

    const distinctive = tokens.filter(
      (t) =>
        !/^(blue|white|black|green|small|large|porcelain|dinner|plate|plates|mugs?|cups?)$/.test(
          t,
        ),
    );
    const check = distinctive.length >= 2 ? distinctive : tokens;
    const hits = check.filter((t) => path.includes(t));
    // Brand + at least one more distinctive token should appear in the path.
    return hits.length >= Math.min(2, check.length);
  } catch {
    return false;
  }
}

/**
 * Keep only gifts whose Buy URL is in web_search sources and looks like a PDP.
 */
export function keepSearchShopGifts(
  rawGifts: SearchGiftRaw[],
  allowedSourceKeys: Set<string>,
  options?: {
    poolSize?: number;
    avoidTitles?: string[];
    /**
     * When false, skip the source∩URL gate and keep clear PDPs only.
     * Used only when the Responses payload omitted tool sources.
     */
    requireSourceMatch?: boolean;
  },
): GiftResultIdea[] {
  const poolSize = options?.poolSize ?? RESULT_POOL_SIZE;
  const avoidTitles = options?.avoidTitles ?? [];
  const requireSourceMatch = options?.requireSourceMatch !== false;
  const seenKeys = new Set<string>();
  const out: GiftResultIdea[] = [];

  for (const [index, gift] of rawGifts.entries()) {
    if (out.length >= poolSize) break;
    const name = (gift.name || "").trim();
    if (!name || name.length > 180) continue;

    if (avoidTitles.some((title) => titleNearMatch(name, title))) continue;

    const buy = resolveBuyLink({
      name,
      url: gift.url ? applyAmazonAssociateTag(String(gift.url)) : undefined,
      storeName: gift.storeName,
    });
    if (!buy) continue;
    if (!isProductPage(buy.url)) continue;
    if (!nameAgreesWithProductUrl(name, buy.url)) continue;
    if (
      requireSourceMatch &&
      !urlInSearchSources(buy.url, allowedSourceKeys)
    ) {
      continue;
    }

    const key = urlKey(buy.url);
    if (!key || seenKeys.has(key)) continue;
    seenKeys.add(key);

    const idSeed = key.replace(/[^a-z0-9]+/gi, "").slice(0, 16) || String(index);
    out.push({
      id: `web-${idSeed}`,
      name: name.slice(0, 140),
      whyItFits:
        (typeof gift.whyItFits === "string" && gift.whyItFits.trim()) ||
        `Found a real product page that fits this gift request.`,
      priceApprox: Number(gift.priceApprox) > 0 ? Number(gift.priceApprox) : 0,
      category: (gift.category || "Gift").slice(0, 80),
      matchScore: Number(gift.matchScore) > 0 ? Number(gift.matchScore) : 88 - index,
      url: buy.url,
      storeName: buy.storeName,
      // Prefer empty images over invented ones; accept only sanitized HTTPS.
      imageUrl: sanitizeImageUrl(gift.imageUrl) || null,
      primaryAngle:
        typeof gift.primaryAngle === "string" && gift.primaryAngle.trim()
          ? gift.primaryAngle.trim().slice(0, 80)
          : null,
    });
  }

  return out;
}

function buildSearchInstructions(targetCount: number): string {
  return [
    "You find real, buyable gift product pages for a shopper note.",
    "You MUST call web_search before answering. Do not invent products or URLs.",
    "Copy Buy URLs exactly from web_search results — never guess or fabricate links.",
    "Search queries should target product pages (e.g. include amazon.com/dp brand + product type), not gift-guide roundups.",
    "Only return product-detail pages (PDPs): Amazon /dp/ or /gp/product/, Williams Sonoma /products/, Nordstrom /s/slug/id, Walmart /ip/, Target /p/, or a brand’s own product page.",
    "Never return gift guides, blog roundups, category pages, or search-results URLs (/s?k=, /search, etc.).",
    "For china / porcelain / named collections (e.g. Royal Copenhagen Blue Fluted), search the exact brand + collection + item type.",
    `Return JSON only: {"gifts":[{"name":"...","whyItFits":"...","priceApprox":123,"category":"...","matchScore":0-100,"primaryAngle":"taste-or-angle","url":"https://...","storeName":"Amazon","imageUrl":""}]}`,
    `Aim for about ${targetCount} distinct gifts that match the person, occasion, budget, and tastes.`,
    "imageUrl may be \"\" — photos are optional.",
    "whyItFits must cite concrete details from the shopper note (who / occasion / budget / tastes).",
    "Do not repeat the same product or the same URL.",
  ].join("\n");
}

function buildSearchInput(
  query: string,
  parsed: ParsedGiftQuery,
  brief: PersonalizationBrief,
  tasteMemory: TasteMemorySignal[] | undefined,
  avoidTitles: string[],
): string {
  const lines = [
    `Shopper note: ${query}`,
    `Parsed hints: ${JSON.stringify(parsed)}`,
    formatBriefForPrompt(brief),
    "Search major retailers for real product pages that fit this note.",
    "Prefer Amazon, Walmart, Target, Nordstrom, Best Buy, Etsy when they have a clear PDP.",
  ];
  if (avoidTitles.length) {
    lines.push(
      `Avoid these already-seen titles (and near-clones): ${JSON.stringify(avoidTitles.slice(0, 40))}`,
    );
  }
  const taste = formatTasteMemoryForPrompt(tasteMemory ?? []);
  if (taste) lines.push(taste);
  lines.push("Call web_search, then return JSON gifts whose urls came from those search sources.");
  return lines.join("\n");
}

export type SearchShopProductsOptions = {
  query: string;
  parsed: ParsedGiftQuery;
  brief: PersonalizationBrief;
  tasteMemory?: TasteMemorySignal[];
  targetCount?: number;
  avoidTitles?: string[];
  /** Cap web_search wait (default SEARCH_TIMEOUT_MS). */
  timeoutMs?: number;
};

/**
 * Search the web for shoppable gift PDPs. Returns [] on missing key / error /
 * empty keep-set so callers can invent concrete fill-ins for gaps.
 */
export async function searchShopProducts(
  options: SearchShopProductsOptions,
): Promise<GiftResultIdea[]> {
  // Smoke / diagnosis only: simulate live web_search miss so invent-parallel
  // can be verified without depending on retailer search.
  if ((process.env.GIFTGURU_FORCE_SEARCH_MISS || "").trim() === "1") {
    console.warn("Search-first forced miss (GIFTGURU_FORCE_SEARCH_MISS=1)");
    return [];
  }

  const apiKey = (process.env.GIFTGURU_AI_API_KEY || "").trim();
  if (!apiKey) return [];

  const targetCount = Math.max(
    4,
    Math.min(options.targetCount ?? SEARCH_TARGET_COUNT, RESULT_POOL_SIZE),
  );
  const baseUrl = (process.env.GIFTGURU_AI_BASE_URL || "https://api.x.ai/v1").replace(
    /\/$/,
    "",
  );
  const model = process.env.GIFTGURU_AI_MODEL || "grok-4.7";

  // Keep search reasoning low for latency (high invent effort is unrelated).
  const body = {
    model,
    temperature: 0.2,
    max_output_tokens: 2800,
    reasoning: { effort: "low" },
    tools: [
      {
        type: "web_search",
        // Narrow retailers so tool turns stay shorter; PDP keep-gate still applies.
        // xAI allows at most 5 domains per web_search call.
        filters: {
          // xAI allows at most 5 domains. Prefer gift-heavy retailers so china /
          // fashion PDPs (Williams Sonoma, Nordstrom) stay in the search keep-set.
          allowed_domains: [
            "amazon.com",
            "williams-sonoma.com",
            "nordstrom.com",
            "walmart.com",
            "target.com",
          ],
        },
      },
    ],
    // Match the verify-products Responses shape that already works in this app.
    input: [
      {
        role: "user",
        content: [
          buildSearchInstructions(targetCount),
          buildSearchInput(
            options.query,
            options.parsed,
            options.brief,
            options.tasteMemory,
            options.avoidTitles ?? [],
          ),
        ].join("\n\n"),
      },
    ],
  };

  const timeoutMs = Math.max(
    8_000,
    Math.min(SEARCH_TIMEOUT_MS, options.timeoutMs ?? SEARCH_TIMEOUT_MS),
  );

  try {
    const fetchSearch = async () =>
      fetch(`${baseUrl}/responses`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });

    let response = await fetchSearch();
    // One retry on rate limit — invent often runs in parallel on the same key.
    if (response.status === 429) {
      await new Promise((resolve) => setTimeout(resolve, 1200));
      response = await fetchSearch();
    }

    if (!response.ok) {
      console.error("Search-first gift lookup failed", response.status);
      return [];
    }

    const data = (await response.json()) as ResponsesPayload & {
      usage?: unknown;
    };
    noteGrokUsage(data.usage);
    const sourceKeys = collectSearchSourceKeys(data);

    const parsedJson = parseGiftJson(extractResponseText(data));
    const rawGifts = [
      ...(Array.isArray(parsedJson?.gifts) ? parsedJson!.gifts! : []),
      ...(Array.isArray(parsedJson?.ideas) ? parsedJson!.ideas! : []),
    ].filter((g) => g && typeof g === "object");

    // Prefer source∩PDP. If the tool payload omitted sources (a known shape
    // miss), soft-keep only clear retailer product pages — still never invent
    // URLs here; invent+verify fills remaining gaps without fake Buy links.
    const requireSourceMatch = sourceKeys.size > 0;
    if (!requireSourceMatch) {
      console.warn(
        "Search-first: no web_search sources — soft-keeping clear PDPs only",
      );
    }

    const kept = keepSearchShopGifts(rawGifts, sourceKeys, {
      poolSize: targetCount,
      avoidTitles: options.avoidTitles,
      requireSourceMatch,
    });
    console.info(
      `Search-first kept ${kept.length}/${rawGifts.length} PDPs` +
        (requireSourceMatch
          ? ` from ${sourceKeys.size} sources`
          : " (PDP soft-keep, no sources)"),
    );
    return kept;
  } catch (error) {
    console.error("Search-first gift lookup error", error);
    return [];
  }
}
