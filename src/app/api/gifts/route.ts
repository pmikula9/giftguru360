import { NextResponse } from "next/server";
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
  try {
    const body = (await request.json()) as {
      query?: unknown;
      forceResults?: unknown;
      similarTo?: unknown;
    };
    const query = typeof body.query === "string" ? body.query : "";
    const forceResults = body.forceResults === true;
    const similarTo = parseSimilarTo(body.similarTo);

    if (!similarTo && !query.trim()) {
      return NextResponse.json(
        { error: "Please describe the gift you’re looking for." },
        { status: 400 },
      );
    }

    if (query.length > 800) {
      return NextResponse.json(
        { error: "Keep your request under 800 characters." },
        { status: 400 },
      );
    }

    const result = await giftProvider.search(query, { forceResults, similarTo });
    return NextResponse.json(result);
  } catch {
    return NextResponse.json(
      { error: "Something went wrong finding gifts. Try again." },
      { status: 500 },
    );
  }
}
