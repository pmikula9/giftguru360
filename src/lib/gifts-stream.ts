import type { FeedbackVote } from "./feedback-signals";
import type { GiftSearchResult } from "./types";

export type GiftsStreamEvent =
  | { type: "started"; t: number }
  | { type: "ping"; t: number }
  | {
      type: "partial";
      result: GiftSearchResult;
      feedbackByTitle?: Record<string, FeedbackVote>;
    }
  | {
      type: "result";
      result: GiftSearchResult;
      feedbackByTitle?: Record<string, FeedbackVote>;
    }
  | { type: "error"; error: string; reason?: string };

/** Keep CDN/proxies from idle-closing long gift searches (~60s first-byte walls). */
export const GIFTS_STREAM_HEARTBEAT_MS = 10_000;

const noStore = { "cache-control": "private, no-store" };

/**
 * NDJSON response: first byte immediately, then heartbeats while work runs,
 * then a final `result` or `error` line.
 */
export function streamGiftsNdjson(
  run: (emit: (event: GiftsStreamEvent) => void) => Promise<void>,
  init?: ResponseInit,
): Response {
  const encoder = new TextEncoder();
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let closed = false;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (event: GiftsStreamEvent) => {
        if (closed) return;
        controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };

      try {
        emit({ type: "started", t: Date.now() });
        heartbeat = setInterval(() => {
          try {
            emit({ type: "ping", t: Date.now() });
          } catch {
            // Stream may already be closed.
          }
        }, GIFTS_STREAM_HEARTBEAT_MS);

        await run(emit);
      } catch (error) {
        console.error("Gift search stream error", error);
        emit({
          type: "error",
          error: "Something went wrong finding gifts. Try again.",
        });
      } finally {
        if (heartbeat) clearInterval(heartbeat);
        if (!closed) {
          closed = true;
          try {
            controller.close();
          } catch {
            // already closed
          }
        }
      }
    },
    cancel() {
      closed = true;
      if (heartbeat) clearInterval(heartbeat);
    },
  });

  const headers = new Headers(init?.headers);
  headers.set("content-type", "application/x-ndjson; charset=utf-8");
  headers.set("cache-control", noStore["cache-control"]);
  // Discourage proxy buffering so heartbeats flush promptly.
  headers.set("x-accel-buffering", "no");

  return new Response(stream, {
    ...init,
    status: init?.status ?? 200,
    headers,
  });
}

export function isGiftsNdjsonResponse(response: Response): boolean {
  const type = (response.headers.get("content-type") || "").toLowerCase();
  return type.includes("application/x-ndjson") || type.includes("ndjson");
}

/**
 * Read a gifts API response: NDJSON stream (with pings) or legacy JSON body.
 */
export async function readGiftsApiResponse(
  response: Response,
  options?: {
    signal?: AbortSignal;
    onPartial?: (
      result: GiftSearchResult & {
        feedbackByTitle?: Record<string, FeedbackVote>;
      },
    ) => void;
  },
): Promise<
  | {
      ok: true;
      data: GiftSearchResult & {
        error?: string;
        reason?: string;
        feedbackByTitle?: Record<string, FeedbackVote>;
      };
    }
  | {
      ok: false;
      data: { error?: string; reason?: string } | null;
      parseError?: unknown;
    }
> {
  if (!isGiftsNdjsonResponse(response)) {
    try {
      const data = (await response.json()) as GiftSearchResult & {
        error?: string;
        reason?: string;
        feedbackByTitle?: Record<string, FeedbackVote>;
      };
      return { ok: true, data };
    } catch (parseError) {
      return { ok: false, data: null, parseError };
    }
  }

  if (!response.body) {
    return {
      ok: false,
      data: { error: "Empty gift search stream." },
    };
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let final:
    | (GiftSearchResult & {
        error?: string;
        reason?: string;
        feedbackByTitle?: Record<string, FeedbackVote>;
      })
    | null = null;
  let streamError: { error?: string; reason?: string } | null = null;

  const handleLine = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let event: GiftsStreamEvent;
    try {
      event = JSON.parse(trimmed) as GiftsStreamEvent;
    } catch {
      return;
    }
    if (event.type === "partial") {
      options?.onPartial?.({
        ...event.result,
        feedbackByTitle: event.feedbackByTitle,
      });
      return;
    }
    if (event.type === "result") {
      final = {
        ...event.result,
        feedbackByTitle: event.feedbackByTitle,
      };
      return;
    }
    if (event.type === "error") {
      streamError = { error: event.error, reason: event.reason };
    }
  };

  try {
    while (true) {
      if (options?.signal?.aborted) {
        await reader.cancel();
        const abortError = new Error("Aborted");
        abortError.name = "AbortError";
        throw abortError;
      }
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) handleLine(line);
    }
    if (buffer.trim()) handleLine(buffer);
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "name" in error &&
      (error as { name: string }).name === "AbortError"
    ) {
      throw error;
    }
    return { ok: false, data: streamError, parseError: error };
  }

  if (final) return { ok: true, data: final };
  if (streamError) return { ok: false, data: streamError };
  if (!response.ok) return { ok: false, data: null };
  return {
    ok: false,
    data: { error: "Gift search ended without results." },
  };
}
