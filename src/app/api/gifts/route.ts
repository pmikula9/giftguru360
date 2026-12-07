import { jsonPrivate, requirePerson } from "@/lib/auth";
import {
  sanitizeExcludeIdeas,
  sanitizeTitleList,
} from "@/lib/expand-ideas";
import { allowGiftSearch } from "@/lib/gift-rate-limit";
import { giftProvider } from "@/lib/gift-provider";
import type { SimilarGiftSeed } from "@/lib/types";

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

export async function POST(request: Request) {
  const identity = await requirePerson(request);
  if (identity instanceof Response) return identity;

  if (!allowGiftSearch(identity.sub)) {
    return jsonPrivate(
      {
        error: "You’re searching a little fast — wait a moment and try again.",
        reason: "rate_limited",
      },
      { status: 429 },
    );
  }

  try {
    const body = (await request.json()) as {
      query?: unknown;
      forceResults?: unknown;
      similarTo?: unknown;
      expand?: unknown;
      excludeIdeas?: unknown;
      dislikedTitles?: unknown;
      likedTitles?: unknown;
    };
    const query = typeof body.query === "string" ? body.query : "";
    const forceResults = body.forceResults === true;
    const expand = body.expand === true;
    const similarTo = parseSimilarTo(body.similarTo);
    const excludeIdeas = expand ? sanitizeExcludeIdeas(body.excludeIdeas) : [];
    const dislikedTitles = expand ? sanitizeTitleList(body.dislikedTitles) : [];
    const likedTitles = expand ? sanitizeTitleList(body.likedTitles) : [];

    if (!similarTo && !query.trim()) {
      return jsonPrivate(
        { error: "Please describe the gift you’re looking for." },
        { status: 400 },
      );
    }

    if (query.length > 800) {
      return jsonPrivate(
        { error: "Keep your request under 800 characters." },
        { status: 400 },
      );
    }

    const result = await giftProvider.search(query, {
      forceResults: forceResults || expand,
      similarTo,
      expand,
      excludeIdeas,
      dislikedTitles,
      likedTitles,
    });
    return jsonPrivate(result);
  } catch {
    return jsonPrivate(
      { error: "Something went wrong finding gifts. Try again." },
      { status: 500 },
    );
  }
}
