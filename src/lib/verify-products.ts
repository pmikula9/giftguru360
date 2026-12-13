/**
 * First-page PDP verify for invent fill-ins (after search-first).
 * Look up real product-detail pages for leading ideas that still lack Buy.
 * Attach Buy + image only on strict title matches. Never remap the invented
 * name onto a different SKU. Unmatched ideas stay visible without Buy.
 *
 * Lookup order:
 * 1. Optional paid shopping API when GIFTGURU_SHOPPING_API_KEY is set
 *    (Rainforest Amazon search by default; SerpAPI when provider=serpapi).
 * 2. Otherwise Grok Responses + web_search (prefer Grok; uses AI key).
 *
 * Primary shoppable results come from search-first (source∩PDP) in
 * search-products.ts — this module only backfills invent gaps on page 1.
 */

import { noteGrokUsage, noteShoppingLookup } from "./api-spend";
import { resolveBuyLink } from "./buy-links";
import { sanitizeImageUrl } from "./image-urls";
import { PAGE_SIZE } from "./pagination";
import { isProductPage } from "./product-pages";
import { normalizeGiftTitle } from "./similar";
import type { GiftResultIdea } from "./types";

/** How many leading ideas to attempt PDP verification for (first page). */
export const VERIFY_FIRST_PAGE_SIZE = 8;

/**
 * Cap how many missing-Buy ideas one Grok verify call tries to resolve.
 * Concrete brand+product names are prioritized into this batch.
 */
const VERIFY_LOOKUP_BATCH = 8;

/** Keep verify bounded so search+invent still finish under the route budget. */
const VERIFY_TIMEOUT_MS = 45_000;
const SHOPPING_IDEA_TIMEOUT_MS = 9_000;
const SHOPPING_CONCURRENCY = 4;

const TITLE_STOP = new Set([
  "the",
  "a",
  "an",
  "and",
  "or",
  "of",
  "for",
  "with",
  "in",
  "on",
  "set",
  "pack",
  "pair",
  "new",
  "gift",
  "gifts",
  "size",
  "small",
  "medium",
  "large",
  "xl",
  "xxl",
  "black",
  "white",
  "red",
  "blue",
  "green",
  "grey",
  "gray",
  "brown",
  "navy",
  "beige",
  "cream",
  "gold",
  "silver",
  "pink",
  "purple",
  "orange",
  "yellow",
  "charcoal",
  "cognac",
  "ivory",
]);

/** Common product-family words — shared alone is not enough for a match. */
const GENERIC_PRODUCT_TOKENS = new Set([
  "golf",
  "ball",
  "balls",
  "dozen",
  "men",
  "women",
  "mens",
  "womens",
  "unisex",
  "classic",
  "original",
  "edition",
  "collection",
  "series",
  "cotton",
  "wool",
  "silk",
  "leather",
  "cashmere",
  "porcelain",
  "dinner",
  "plate",
  "plates",
]);

/**
 * Collection / line tokens that distinguish near siblings
 * (e.g. Blue Fluted Plain vs Blue Fluted Mega).
 */
const LINE_DISTINGUISHERS = new Set([
  "plain",
  "mega",
  "half",
  "lace",
  "full",
  "princess",
  "flora",
  "elements",
  "white",
  "black",
  "pro",
  "max",
  "lite",
  "plus",
  "mini",
  "air",
  "se",
]);

type LookupHit = {
  title: string;
  url: string;
  imageUrl?: string | null;
  storeName?: string | null;
};

type VerifyMatchPayload = {
  id?: string;
  found?: boolean;
  productTitle?: string;
  url?: string;
  imageUrl?: string | null;
  storeName?: string | null;
  confidence?: string;
};

function significantTokens(title: string): string[] {
  return normalizeGiftTitle(title)
    .split(" ")
    .map((t) => t.trim())
    .filter((t) => t.length > 2 && !TITLE_STOP.has(t) && !/^\d+$/.test(t));
}

const VAGUE_TITLE_STARTERS = new Set([
  "generic",
  "soft",
  "cozy",
  "nice",
  "lovely",
  "beautiful",
  "elegant",
  "classic",
  "simple",
  "scented",
  "handmade",
  "custom",
  "personalized",
  "assorted",
  "gift",
]);

/**
 * True for invent titles that look like a real brand + product line
 * (e.g. "Royal Copenhagen Blue Fluted Plain…") — prioritize these for PDP verify.
 */
export function isConcreteBrandProductIdea(name: string): boolean {
  const tokens = significantTokens(name);
  if (tokens.length < 4) return false;
  const raw = (name || "").trim();
  if (!raw) return false;

  // Multi-word brand lead: "Royal Copenhagen …", "Williams Sonoma …"
  const twoWordBrand = raw.match(
    /^([A-Z][A-Za-z0-9'’-]*)\s+([A-Z][A-Za-z0-9'’-]*)\b/,
  );
  if (twoWordBrand) return true;

  // Single brand lead + enough specificity (Titleist Pro V1 …)
  const oneWordBrand = raw.match(/^([A-Z][A-Za-z0-9'’-]*)\b/);
  if (!oneWordBrand) return false;
  const starter = oneWordBrand[1].toLowerCase();
  if (VAGUE_TITLE_STARTERS.has(starter)) return false;
  return tokens.length >= 5;
}

function brandTokensMatch(
  ideaTokens: string[],
  candidateTokens: string[],
  candidateJoined: string,
): boolean {
  if (!ideaTokens.length) return false;
  const candidateSet = new Set(candidateTokens);
  const first = ideaTokens[0];
  const second = ideaTokens[1];

  // Multi-word brands ("royal copenhagen", "williams sonoma").
  if (first && second && first.length >= 3 && second.length >= 3) {
    const twoWord =
      (candidateSet.has(first) && candidateSet.has(second)) ||
      candidateJoined.includes(`${first} ${second}`);
    if (twoWord) return true;
  }

  if (!first || first.length < 3) return false;
  return (
    candidateSet.has(first) ||
    candidateTokens.some((t) => t.startsWith(first) || first.startsWith(t)) ||
    candidateJoined.includes(first)
  );
}

/**
 * Strict invent↔listing match. Requires shared brand-ish first token when
 * present, and strong token overlap. Prefer rejecting a near miss over
 * attaching the wrong PDP.
 */
export function isStrictProductTitleMatch(
  ideaTitle: string,
  candidateTitle: string,
): boolean {
  const ideaTokens = significantTokens(ideaTitle);
  const candidateTokens = significantTokens(candidateTitle);
  if (ideaTokens.length < 2 || candidateTokens.length < 2) return false;

  const candidateSet = new Set(candidateTokens);
  const candidateJoined = candidateTokens.join(" ");

  if (!brandTokensMatch(ideaTokens, candidateTokens, candidateJoined)) {
    return false;
  }

  const tokenMatches = (token: string): boolean =>
    candidateSet.has(token) ||
    candidateTokens.some(
      (c) =>
        c.includes(token) ||
        token.includes(c) ||
        (token.length > 4 && c.startsWith(token.slice(0, 4))),
    );

  const shared = ideaTokens.filter(tokenMatches);

  if (shared.length < 2) return false;
  if (shared.length / ideaTokens.length < 0.6) return false;

  // Brand + generic family words ("Titleist" + "golf balls dozen") must not
  // attach a different model (Pro V1 vs Velocity).
  const distinctiveIdea = ideaTokens.filter(
    (t) => !GENERIC_PRODUCT_TOKENS.has(t),
  );
  if (distinctiveIdea.length >= 2) {
    const distinctiveShared = distinctiveIdea.filter(tokenMatches);
    if (distinctiveShared.length / distinctiveIdea.length < 0.7) {
      return false;
    }
  }

  // Reject sibling collection lines when the idea names a distinguisher
  // the listing replaces (Plain vs Mega, Pro vs Max, etc.).
  const ideaLines = ideaTokens.filter((t) => LINE_DISTINGUISHERS.has(t));
  const candLines = candidateTokens.filter((t) => LINE_DISTINGUISHERS.has(t));
  if (
    ideaLines.length &&
    candLines.length &&
    !ideaLines.some((t) => candLines.includes(t))
  ) {
    return false;
  }

  // Reject when the listing is clearly a different product family
  // (e.g. invent "scarf" vs listing "sweater") if both carry type nouns.
  const typeHints = [
    "scarf",
    "wrap",
    "sweater",
    "coat",
    "bag",
    "watch",
    "glove",
    "ball",
    "shoes",
    "boot",
    "mug",
    "plate",
    "teapot",
    "perfume",
    "serum",
    "headphones",
  ];
  const ideaTypes = ideaTokens.filter((t) => typeHints.includes(t));
  const candTypes = candidateTokens.filter((t) => typeHints.includes(t));
  if (
    ideaTypes.length &&
    candTypes.length &&
    !ideaTypes.some((t) => candTypes.includes(t))
  ) {
    return false;
  }

  return true;
}

/** Prefer concrete brand+product invent titles when picking the verify batch. */
export function pickVerifyLookupIdeas(
  ideas: GiftResultIdea[],
  limit: number = VERIFY_LOOKUP_BATCH,
): GiftResultIdea[] {
  const missing = ideas.filter((idea) => !idea.url);
  const concrete = missing.filter((idea) =>
    isConcreteBrandProductIdea(idea.name),
  );
  const vague = missing.filter(
    (idea) => !isConcreteBrandProductIdea(idea.name),
  );
  return [...concrete, ...vague].slice(0, Math.max(1, limit));
}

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

function attachHit(idea: GiftResultIdea, hit: LookupHit): GiftResultIdea {
  if (!isStrictProductTitleMatch(idea.name, hit.title)) {
    return idea;
  }

  const buy = resolveBuyLink({
    name: idea.name,
    url: applyAmazonAssociateTag(hit.url),
    storeName: hit.storeName,
  });
  // Require a real product-detail page — never a search or generic storefront.
  if (!buy || !isProductPage(buy.url)) return idea;

  // Keep invented title / why-copy — only fill missing Buy / image.
  return {
    ...idea,
    url: idea.url || buy.url,
    storeName: idea.storeName || buy.storeName,
    imageUrl: idea.imageUrl || sanitizeImageUrl(hit.imageUrl) || null,
  };
}

function shoppingProvider(): "rainforest" | "serpapi" | "none" {
  const key = (process.env.GIFTGURU_SHOPPING_API_KEY || "").trim();
  if (!key) return "none";
  const raw = (process.env.GIFTGURU_SHOPPING_PROVIDER || "rainforest")
    .trim()
    .toLowerCase();
  if (raw === "serpapi" || raw === "serp") return "serpapi";
  return "rainforest";
}

async function lookupRainforest(title: string, apiKey: string): Promise<LookupHit | null> {
  const url = new URL("https://api.rainforestapi.com/request");
  url.searchParams.set("api_key", apiKey);
  url.searchParams.set("type", "search");
  url.searchParams.set("amazon_domain", "amazon.com");
  url.searchParams.set("search_term", title.slice(0, 180));

  const response = await fetch(url.toString(), {
    signal: AbortSignal.timeout(SHOPPING_IDEA_TIMEOUT_MS),
  });
  if (!response.ok) return null;
  noteShoppingLookup();

  const data = (await response.json()) as {
    search_results?: Array<{
      title?: string;
      link?: string;
      image?: string;
      asin?: string;
    }>;
  };

  for (const row of data.search_results || []) {
    const candidateTitle = (row.title || "").trim();
    const link =
      (typeof row.link === "string" && row.link) ||
      (row.asin ? `https://www.amazon.com/dp/${row.asin}` : "");
    if (!candidateTitle || !link) continue;
    if (!isStrictProductTitleMatch(title, candidateTitle)) continue;
    return {
      title: candidateTitle,
      url: link,
      imageUrl: row.image || null,
      storeName: "Amazon",
    };
  }
  return null;
}

async function lookupSerpApi(title: string, apiKey: string): Promise<LookupHit | null> {
  const url = new URL("https://serpapi.com/search.json");
  url.searchParams.set("engine", "amazon");
  url.searchParams.set("k", title.slice(0, 180));
  url.searchParams.set("amazon_domain", "amazon.com");
  url.searchParams.set("api_key", apiKey);

  const response = await fetch(url.toString(), {
    signal: AbortSignal.timeout(SHOPPING_IDEA_TIMEOUT_MS),
  });
  if (!response.ok) return null;
  noteShoppingLookup();

  const data = (await response.json()) as {
    organic_results?: Array<{
      title?: string;
      link?: string;
      thumbnail?: string;
      asin?: string;
    }>;
  };

  for (const row of data.organic_results || []) {
    const candidateTitle = (row.title || "").trim();
    const link =
      (typeof row.link === "string" && row.link) ||
      (row.asin ? `https://www.amazon.com/dp/${row.asin}` : "");
    if (!candidateTitle || !link) continue;
    if (!isStrictProductTitleMatch(title, candidateTitle)) continue;
    return {
      title: candidateTitle,
      url: link,
      imageUrl: row.thumbnail || null,
      storeName: "Amazon",
    };
  }
  return null;
}

async function mapPool<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;

  async function run(): Promise<void> {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await worker(items[index], index);
    }
  }

  const runners = Array.from(
    { length: Math.min(concurrency, items.length) },
    () => run(),
  );
  await Promise.all(runners);
  return results;
}

async function verifyWithShoppingApi(
  ideas: GiftResultIdea[],
): Promise<GiftResultIdea[]> {
  const apiKey = (process.env.GIFTGURU_SHOPPING_API_KEY || "").trim();
  const provider = shoppingProvider();
  if (!apiKey || provider === "none") return ideas;

  const needLookup = pickVerifyLookupIdeas(ideas, VERIFY_FIRST_PAGE_SIZE);
  if (!needLookup.length) return ideas;
  const lookupIds = new Set(needLookup.map((idea) => idea.id));

  const verifiedHits = await mapPool(
    needLookup,
    SHOPPING_CONCURRENCY,
    async (idea) => {
      try {
        const hit =
          provider === "serpapi"
            ? await lookupSerpApi(idea.name, apiKey)
            : await lookupRainforest(idea.name, apiKey);
        if (!hit) return idea;
        return attachHit(idea, hit);
      } catch (error) {
        console.error("Shopping PDP verify failed", idea.id, error);
        return idea;
      }
    },
  );
  const byId = new Map(verifiedHits.map((idea) => [idea.id, idea]));

  return ideas.map((idea) => {
    if (!lookupIds.has(idea.id)) return idea;
    return byId.get(idea.id) || idea;
  });
}

function extractResponseText(data: {
  output_text?: unknown;
  output?: Array<{
    type?: string;
    content?: Array<{ type?: string; text?: string }>;
  }>;
}): string {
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

function parseJsonObject(text: string): { matches?: VerifyMatchPayload[] } | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed) as { matches?: VerifyMatchPayload[] };
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1)) as {
          matches?: VerifyMatchPayload[];
        };
      } catch {
        return null;
      }
    }
    return null;
  }
}

type VerifyDomainMode = "gift_retail" | "open";

function verifyWebSearchTool(mode: VerifyDomainMode): {
  type: string;
  filters?: { allowed_domains: string[] };
} {
  if (mode === "open") {
    // Brand manufacturer hosts (royalcopenhagen.com, etc.) are reachable.
    return { type: "web_search" };
  }
  // xAI allows at most 5 domains — gift/home specialty + Amazon.
  return {
    type: "web_search",
    filters: {
      allowed_domains: [
        "amazon.com",
        "williams-sonoma.com",
        "nordstrom.com",
        "macys.com",
        "crateandbarrel.com",
      ],
    },
  };
}

function applyVerifyMatches(
  ideas: GiftResultIdea[],
  needLookup: GiftResultIdea[],
  matches: VerifyMatchPayload[],
): GiftResultIdea[] {
  const byId = new Map<string, VerifyMatchPayload>();
  for (const match of matches) {
    if (typeof match.id === "string" && match.id.trim()) {
      byId.set(match.id.trim(), match);
    }
  }
  const lookupIndexById = new Map(
    needLookup.map((idea, index) => [idea.id, index] as const),
  );

  return ideas.map((idea) => {
    if (idea.url) return idea;
    if (!lookupIndexById.has(idea.id)) return idea;
    const lookupIndex = lookupIndexById.get(idea.id);
    const match =
      byId.get(idea.id) ||
      (lookupIndex != null
        ? byId.get(String(lookupIndex + 1)) || byId.get(`ai-${lookupIndex}`)
        : undefined);

    if (match?.found && match.url && match.productTitle) {
      const confidence = (match.confidence || "").toLowerCase();
      if (confidence && confidence !== "exact" && confidence !== "close") {
        return idea;
      }
      return attachHit(idea, {
        title: match.productTitle,
        url: match.url,
        imageUrl: match.imageUrl,
        storeName: match.storeName,
      });
    }
    return idea;
  });
}

async function runGrokVerifyPass(
  ideas: GiftResultIdea[],
  needLookup: GiftResultIdea[],
  mode: VerifyDomainMode,
  timeoutMs: number,
): Promise<GiftResultIdea[]> {
  const apiKey = (process.env.GIFTGURU_AI_API_KEY || "").trim();
  if (!apiKey || !needLookup.length) return ideas;

  const baseUrl = (process.env.GIFTGURU_AI_BASE_URL || "https://api.x.ai/v1").replace(
    /\/$/,
    "",
  );
  const model = process.env.GIFTGURU_AI_MODEL || "grok-4.7";
  const catalog = needLookup
    .map((idea, index) => `${index + 1}. id=${idea.id} :: ${idea.name}`)
    .join("\n");

  const reasoningEffort = (
    process.env.GIFTGURU_AI_REASONING_EFFORT || "low"
  )
    .trim()
    .toLowerCase();
  const effort =
    reasoningEffort === "medium" ||
    reasoningEffort === "high" ||
    reasoningEffort === "xhigh" ||
    reasoningEffort === "low"
      ? reasoningEffort
      : "low";

  const body = {
    model,
    temperature: 0,
    max_output_tokens: 1800,
    reasoning: { effort },
    tools: [verifyWebSearchTool(mode)],
    input: [
      {
        role: "user",
        content: [
          "Verify whether each invented gift idea exists as a real buyable product.",
          "Call web_search for each product using the FULL brand + product line + type.",
          "Example query: \"Royal Copenhagen Blue Fluted Plain dinner plate product\".",
          "Reply with JSON only in this shape:",
          '{"matches":[{"id":"ai-0","found":true,"productTitle":"Exact listing title","url":"https://retailer/.../dp-or-pdp","imageUrl":"https://...","storeName":"Amazon","confidence":"exact"}]}',
          "Rules:",
          "- found=true ONLY for the same product (brand + collection/line + type). If unsure, found=false and omit url.",
          "- url must be a product-detail page (PDP), never a search/results or category URL.",
          "- Prefer the brand’s own product page, then major retailers (Amazon /dp/, Williams Sonoma /products/, Nordstrom /s/slug/id).",
          "- Never invent or guess URLs — copy them from web_search results only.",
          "- Do not rename or replace the idea — only report a matching listing when exact.",
          "- Include imageUrl when a real product image URL is known; otherwise null.",
          "Products to verify:",
          catalog,
        ].join("\n"),
      },
    ],
  };

  try {
    const response = await fetch(`${baseUrl}/responses`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) {
      console.error("Grok PDP verify failed", response.status, mode);
      return ideas;
    }

    const data = (await response.json()) as {
      output_text?: unknown;
      usage?: unknown;
      output?: Array<{
        type?: string;
        content?: Array<{ type?: string; text?: string }>;
        action?: { sources?: Array<{ type?: string; url?: string }> };
      }>;
    };
    noteGrokUsage(data.usage);

    const parsed = parseJsonObject(extractResponseText(data));
    return applyVerifyMatches(ideas, needLookup, parsed?.matches || []);
  } catch (error) {
    console.error("Grok PDP verify error", mode, error);
    return ideas;
  }
}

export type VerifyBudgetOptions = {
  /**
   * Wall-clock ms left for PDP verify. When low, skip or shorten verify so
   * invent/search ideas still return under the route maxDuration.
   */
  budgetMs?: number;
};

/** How to spend a verify budget across gift-retail + optional open retry. */
export function planVerifyPasses(budgetMs: number | undefined): {
  skip: boolean;
  firstPassMs: number;
  openRetryMs: number;
  lookupBatch: number;
} {
  // Only skip Buy verify when the host is about to cut us off — never as a
  // strategy to “beat the deadline” on niche searches.
  const HARD_SKIP_MS = 10_000;
  const OPEN_RETRY_MS = 25_000;
  const full = VERIFY_TIMEOUT_MS + OPEN_RETRY_MS;

  if (budgetMs != null && budgetMs < HARD_SKIP_MS) {
    return { skip: true, firstPassMs: 0, openRetryMs: 0, lookupBatch: 0 };
  }

  const available = budgetMs == null ? full : budgetMs;
  // Prefer both passes whenever possible.
  if (available >= full) {
    return {
      skip: false,
      firstPassMs: VERIFY_TIMEOUT_MS,
      openRetryMs: OPEN_RETRY_MS,
      lookupBatch: VERIFY_LOOKUP_BATCH,
    };
  }

  // Split remaining time: keep a first pass, then whatever is left for open retry.
  const firstPassMs = Math.min(
    VERIFY_TIMEOUT_MS,
    Math.max(HARD_SKIP_MS, available - Math.min(OPEN_RETRY_MS, available / 2)),
  );
  const openRetryMs = Math.max(0, available - firstPassMs);
  return {
    skip: false,
    firstPassMs,
    openRetryMs,
    lookupBatch: VERIFY_LOOKUP_BATCH,
  };
}

async function verifyWithGrok(
  ideas: GiftResultIdea[],
  options?: VerifyBudgetOptions,
): Promise<GiftResultIdea[]> {
  const plan = planVerifyPasses(options?.budgetMs);
  if (plan.skip) {
    console.warn("Skipping Grok PDP verify — pipeline budget too low");
    return ideas;
  }

  // Prefer concrete brand+product invent titles anywhere in the pool
  // (not only the first page), so china / fashion fill-ins still get Buy.
  const needLookup = pickVerifyLookupIdeas(ideas, plan.lookupBatch);
  if (!needLookup.length) return ideas;

  let next = await runGrokVerifyPass(
    ideas,
    needLookup,
    "gift_retail",
    plan.firstPassMs,
  );

  // Second short pass for concrete brand ideas still missing Buy — open web
  // search so manufacturer PDPs (e.g. royalcopenhagen.com) can attach.
  // Skipped when the pipeline deadline leaves no room (niche / slow invent).
  if (!plan.openRetryMs) return next;

  const stillConcrete = needLookup.filter((idea) => {
    if (!isConcreteBrandProductIdea(idea.name)) return false;
    const updated = next.find((row) => row.id === idea.id);
    return Boolean(updated && !updated.url);
  });
  if (stillConcrete.length) {
    next = await runGrokVerifyPass(
      next,
      stillConcrete.slice(0, 4),
      "open",
      plan.openRetryMs,
    );
  }

  return next;
}

/**
 * Prefer shoppable cards on the first page without dropping unmatched ideas.
 * Relative order within Buy / no-Buy groups is preserved.
 */
export function prioritizeVerifiedOnFirstPage(
  ideas: GiftResultIdea[],
  pageSize: number = PAGE_SIZE,
): GiftResultIdea[] {
  const windowSize = Math.max(pageSize, VERIFY_FIRST_PAGE_SIZE);
  const head = ideas.slice(0, windowSize);
  const tail = ideas.slice(windowSize);
  const withBuy = head.filter((idea) => Boolean(idea.url));
  const withoutBuy = head.filter((idea) => !idea.url);
  return [...withBuy, ...withoutBuy, ...tail];
}

/**
 * Verify PDPs for the first page of invented ideas.
 * Shopping API first (when keyed); else Grok web_search. Soft-fails open.
 * Pass budgetMs so Buy lookup cannot starve returning ideas on niche searches.
 */
export async function verifyFirstPageProducts(
  ideas: GiftResultIdea[],
  options?: VerifyBudgetOptions,
): Promise<GiftResultIdea[]> {
  if (!ideas.length) return ideas;

  const plan = planVerifyPasses(options?.budgetMs);
  if (plan.skip) {
    console.warn("Skipping PDP verify — returning ideas without Buy backfill");
    return prioritizeVerifiedOnFirstPage(ideas, PAGE_SIZE);
  }

  let next = ideas;
  if (shoppingProvider() !== "none") {
    next = await verifyWithShoppingApi(next);
  }

  const needsGrok =
    next.some((idea) => !idea.url && isConcreteBrandProductIdea(idea.name)) ||
    next.slice(0, VERIFY_FIRST_PAGE_SIZE).some((idea) => !idea.url);
  if (needsGrok && process.env.GIFTGURU_AI_API_KEY) {
    const spentHint = shoppingProvider() !== "none" ? 9_000 : 0;
    const grokBudget =
      options?.budgetMs == null
        ? undefined
        : Math.max(0, options.budgetMs - spentHint);
    next = await verifyWithGrok(next, { budgetMs: grokBudget });
  }

  return prioritizeVerifiedOnFirstPage(next, PAGE_SIZE);
}
