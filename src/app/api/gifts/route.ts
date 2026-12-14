import {
  releaseGiftSearchSpend,
  reserveGiftSearchSpend,
  withGiftSearchSpend,
} from "@/lib/api-spend";
import {
  clientIp,
  jsonPrivate,
  optionalAccount,
} from "@/lib/auth";
import {
  sanitizeExcludeIdeas,
  sanitizeTitleList,
} from "@/lib/expand-ideas";
import {
  listFeedbackForPerson,
  mergeTasteSignals,
  normalizeSessionSignals,
  signalFromRow,
  votesByTitleKey,
} from "@/lib/feedback";
import {
  beginGiftSearch,
  releaseGiftSearch,
} from "@/lib/gift-rate-limit";
import { giftProvider } from "@/lib/gift-provider";
import { streamGiftsNdjson } from "@/lib/gifts-stream";
import { getPersonForOwner, trimField } from "@/lib/people";
import { sanitizeModifiers } from "@/lib/search-modifiers";
import type { SimilarGiftSeed } from "@/lib/types";

/**
 * Search-first (web_search) + invent + Buy verify can take many minutes on
 * very specific niche requests. Prefer finishing the full pipeline (including
 * Buy lookup) over cutting short. UI shows ongoing progress while we work.
 *
 * Must be a numeric literal (Next parses route segment config statically).
 * Keep in sync with GIFTS_ROUTE_MAX_DURATION_SEC in search-duration.ts (800).
 */
export const maxDuration = 800;

function parseSimilarTo(raw: unknown): SimilarGiftSeed | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const body = raw as Record<string, unknown>;
  if (typeof body.name !== "string" || !body.name.trim()) return undefined;

  return {
    id: typeof body.id === "string" ? body.id : undefined,
    name: body.name,
    category: typeof body.category === "string" ? body.category : undefined,
    priceApprox:
      typeof body.priceApprox === "number" ? body.priceApprox : undefined,
    whyItFits: typeof body.whyItFits === "string" ? body.whyItFits : undefined,
    url: typeof body.url === "string" ? body.url : undefined,
  };
}

function uniqueTitles(...lists: string[][]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const list of lists) {
    for (const title of list) {
      const key = title.trim().toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(title.trim());
    }
  }
  return out.slice(0, 40);
}

export async function POST(request: Request) {
  // Guests can search. People, saved lists, and remembered thumbs need an account.
  const account = await optionalAccount(request);
  const audience = account ? "signed" : "anon";
  const rateKey = account ? `acct:${account.id}` : `ip:${clientIp(request)}`;

  if (!beginGiftSearch(rateKey, audience)) {
    return jsonPrivate(
      {
        error: "You’re searching a little fast — wait a moment and try again.",
        reason: "rate_limited",
      },
      { status: 429 },
    );
  }

  const spendReservation = await reserveGiftSearchSpend();
  if (!spendReservation) {
    releaseGiftSearch(rateKey);
    return jsonPrivate(
      {
        error:
          "GiftGuru360 hit today’s free search budget ($2). Please try again tomorrow.",
        reason: "daily_spend_cap",
      },
      { status: 429 },
    );
  }

  let body: {
    query?: unknown;
    forceResults?: unknown;
    similarTo?: unknown;
    expand?: unknown;
    excludeIdeas?: unknown;
    dislikedTitles?: unknown;
    likedTitles?: unknown;
    /** Accumulated steers; merged onto base query without replacing it. */
    modifiers?: unknown;
    personId?: unknown;
    sessionFeedback?: unknown;
    allowSampleFallback?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    await releaseGiftSearchSpend(spendReservation);
    releaseGiftSearch(rateKey);
    return jsonPrivate(
      { error: "Something went wrong finding gifts. Try again." },
      { status: 500 },
    );
  }

  const query = typeof body.query === "string" ? body.query : "";
  const forceResults = body.forceResults === true;
  const expand = body.expand === true;
  const allowSampleFallback = body.allowSampleFallback === true;
  const similarTo = parseSimilarTo(body.similarTo);
  const excludeIdeas = expand ? sanitizeExcludeIdeas(body.excludeIdeas) : [];
  // Steers from the results footer — keep separate from the base brief.
  const modifiers = sanitizeModifiers(body.modifiers);
  // Taste memory only when this account owns the linked person.
  const personId = account ? trimField(body.personId, 80) : "";
  // With a linked person, ignore client session thumbs so Person A's votes
  // never steer Person B (DB taste memory for that personId is enough).
  const sessionFeedback = personId
    ? []
    : normalizeSessionSignals(body.sessionFeedback);

  if (!similarTo && !query.trim()) {
    await releaseGiftSearchSpend(spendReservation);
    releaseGiftSearch(rateKey);
    return jsonPrivate(
      { error: "Please describe the gift you’re looking for." },
      { status: 400 },
    );
  }

  // Length check is on the base brief only — modifiers attach server-side.
  if (query.length > 800) {
    await releaseGiftSearchSpend(spendReservation);
    releaseGiftSearch(rateKey);
    return jsonPrivate(
      { error: "Keep your request under 800 characters." },
      { status: 400 },
    );
  }

  // Stream NDJSON with immediate first byte + heartbeats so CDN/proxies do not
  // idle-timeout while search+invent+verify run (measured ~61s silent wait).
  return streamGiftsNdjson(async (emit) => {
    try {
      await withGiftSearchSpend(spendReservation, async () => {
        let persistedSignals = [] as ReturnType<typeof signalFromRow>[];
        if (personId && account) {
          // Soft-fail taste memory: a DB blip must not 500 the whole gift search.
          try {
            const person = await getPersonForOwner(account, personId);
            if (person) {
              const rows = await listFeedbackForPerson(account, personId);
              persistedSignals = rows.map(signalFromRow);
            }
          } catch (error) {
            console.error("Gift search taste-memory lookup failed", error);
          }
        }

        const tasteMemory = mergeTasteSignals(persistedSignals, sessionFeedback);
        const likedTitles = uniqueTitles(
          sanitizeTitleList(body.likedTitles),
          tasteMemory.filter((s) => s.vote === "up").map((s) => s.title),
        );
        const dislikedTitles = uniqueTitles(
          sanitizeTitleList(body.dislikedTitles),
          tasteMemory.filter((s) => s.vote === "down").map((s) => s.title),
        );

        const feedbackByTitle = votesByTitleKey(tasteMemory);
        const result = await giftProvider.search(query, {
          forceResults: forceResults || expand,
          similarTo,
          expand,
          excludeIdeas,
          dislikedTitles,
          likedTitles,
          modifiers,
          tasteMemory,
          allowSampleFallback,
          onPartial: (partial) => {
            if (partial.status !== "results" || !partial.ideas.length) return;
            emit({
              type: "partial",
              result: partial,
              feedbackByTitle,
            });
          },
        });

        emit({
          type: "result",
          result,
          feedbackByTitle,
        });
      });
    } finally {
      releaseGiftSearch(rateKey);
    }
  });
}
