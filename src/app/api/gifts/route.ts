import { NextResponse } from "next/server";
import { giftProvider } from "@/lib/gift-provider";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      query?: unknown;
      forceResults?: unknown;
    };
    const query = typeof body.query === "string" ? body.query : "";
    const forceResults = body.forceResults === true;

    if (!query.trim()) {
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

    const result = await giftProvider.search(query, { forceResults });
    return NextResponse.json(result);
  } catch {
    return NextResponse.json(
      { error: "Something went wrong finding gifts. Try again." },
      { status: 500 },
    );
  }
}
