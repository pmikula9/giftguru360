"use client";

import { FormEvent, useEffect, useId, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { SaveToListDialog } from "@/components/SaveToListDialog";
import { SiteHeader } from "@/components/SiteHeader";
import {
  extractBrandHint,
  feedbackTitleKey,
  type FeedbackVote,
  type TasteMemorySignal,
} from "@/lib/feedback-signals";
import { storeNameFromUrl } from "@/lib/buy-links";
import { readGiftsApiResponse } from "@/lib/gifts-stream";
import { PAGE_SIZE } from "@/lib/pagination";
import { SEARCH_CLIENT_TIMEOUT_MS } from "@/lib/search-duration";
import {
  appendModifier,
  MAX_MODIFIER_CHARS,
  sanitizeModifiers,
} from "@/lib/search-modifiers";
import type { GiftResultIdea, GiftSearchResult } from "@/lib/types";

const EXAMPLE =
  "a christmas gift for my wife that is less than $900, she likes cashmere, china, european fashion";

const GENERIC_EXAMPLE = "gift for my mom";

type SearchProgressMode = "primary" | "similar" | "expand" | "retry";

/** Time-staged copy so a long Grok web_search feels like progress, not a hang. */
const PRIMARY_PROGRESS_STEPS: Array<{ afterMs: number; label: string; detail: string }> = [
  {
    afterMs: 0,
    label: "Reading your request",
    detail: "Picking up who it’s for, the occasion, budget, and tastes.",
  },
  {
    afterMs: 4_000,
    label: "Searching real product pages",
    detail: "Looking across major retailers for buyable matches — this can take a minute.",
  },
  {
    afterMs: 22_000,
    label: "Matching pages to this person",
    detail: "Keeping only product pages that fit the brief (not gift guides or search dumps).",
  },
  {
    afterMs: 45_000,
    label: "Shaping personalized ideas",
    detail: "Filling any gaps with concrete gift ideas tailored to your details.",
  },
  {
    afterMs: 75_000,
    label: "Still working on this search",
    detail: "Very specific gifts can take a few minutes. We’re still looking — hang tight.",
  },
  {
    afterMs: 120_000,
    label: "Checking more retailers",
    detail: "Digging for exact product pages that fit the details you typed.",
  },
  {
    afterMs: 180_000,
    label: "Confirming buyable matches",
    detail: "Attaching real product links where we can. Still in progress.",
  },
  {
    afterMs: 240_000,
    label: "Finishing a thorough pass",
    detail: "Almost done wrapping the list — specific requests get a longer look on purpose.",
  },
  {
    afterMs: 360_000,
    label: "Still digging carefully",
    detail: "Detailed gift hunts can run well past five minutes — we’re still on it.",
  },
  {
    afterMs: 480_000,
    label: "Keeping this search going",
    detail: "Preferring a complete list over cutting short. Hang tight.",
  },
  {
    afterMs: 600_000,
    label: "Long thorough pass",
    detail: "Still matching product pages and ideas — this is taking the time it needs.",
  },
  {
    afterMs: 720_000,
    label: "Wrapping a deep search",
    detail: "Almost at the host limit — finishing invent and Buy checks when we can.",
  },
];

/** Rotating WIP lines after the last staged step so long waits stay “alive”. */
const PRIMARY_LATE_WIP_DETAILS = [
  "Still working — specific gift hunts often take longer than a quick search.",
  "We’re not stuck: still matching brands, collections, and product pages.",
  "Hang tight — finishing invent + buy-link checks for this request.",
  "In progress: preferring real product pages over rushing an empty result.",
];

const SIMILAR_PROGRESS_STEPS = [
  {
    afterMs: 0,
    label: "Finding similar gifts",
    detail: "Staying in the same genre as the idea you picked.",
  },
  {
    afterMs: 8_000,
    label: "Narrowing the lane",
    detail: "Looking for nearby alternatives — not the same item.",
  },
  {
    afterMs: 22_000,
    label: "Searching product pages",
    detail: "Checking retailers for buyable matches in this genre.",
  },
  {
    afterMs: 45_000,
    label: "Still searching",
    detail: "Similar picks can take a few minutes on purpose. Still working.",
  },
  {
    afterMs: 75_000,
    label: "Shaping similar ideas",
    detail: "Filling gaps with nearby alternatives — hang tight.",
  },
  {
    afterMs: 120_000,
    label: "Checking more retailers",
    detail: "Still in the same genre — digging for more product pages.",
  },
  {
    afterMs: 180_000,
    label: "Confirming buyable matches",
    detail: "Attaching real product links where we can. Still in progress.",
  },
  {
    afterMs: 240_000,
    label: "Finishing a thorough pass",
    detail: "Almost done — Find similar gets the same long look as a full search.",
  },
  {
    afterMs: 360_000,
    label: "Still digging carefully",
    detail: "Nearby picks can take many minutes — still working in the same genre.",
  },
  {
    afterMs: 480_000,
    label: "Keeping Find similar going",
    detail: "Preferring a complete list over cutting short. Hang tight.",
  },
  {
    afterMs: 600_000,
    label: "Long thorough pass",
    detail: "Still matching product pages and ideas — this is taking the time it needs.",
  },
  {
    afterMs: 720_000,
    label: "Wrapping a deep similar search",
    detail: "Almost at the host limit — finishing invent and Buy checks when we can.",
  },
];

const SIMILAR_LATE_WIP_DETAILS = [
  "Still working — similar gifts often need an extra pass.",
  "Not stuck: still matching the same genre and product pages.",
  "Hang tight — finishing invent + buy-link checks for nearby picks.",
  "In progress: preferring real product pages over rushing an empty result.",
];

const EXPAND_PROGRESS_STEPS = [
  {
    afterMs: 0,
    label: "Finding more ideas",
    detail: "Expanding the search with fresh picks you haven’t seen yet.",
  },
  {
    afterMs: 15_000,
    label: "Still expanding",
    detail: "Inventing another batch while skipping duplicates. Hang tight.",
  },
  {
    afterMs: 45_000,
    label: "Still working on more ideas",
    detail: "In progress — building another batch without repeats.",
  },
];

function progressStepsFor(mode: SearchProgressMode) {
  if (mode === "similar") return SIMILAR_PROGRESS_STEPS;
  if (mode === "expand") return EXPAND_PROGRESS_STEPS;
  return PRIMARY_PROGRESS_STEPS;
}

function formatElapsedClock(elapsedMs: number): string {
  const totalSec = Math.max(0, Math.floor(elapsedMs / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins <= 0) return `${Math.max(1, secs)}s`;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

/** Only a near-instant drop counts as a real connection blip. */
const SHORT_NETWORK_BLIP_MS = 8_000;

/** Treat waits past this as deep hunts interrupted mid-flight (not a quick miss). */
const DEEP_HUNT_INTERRUPT_MS = 180_000;

function searchWaitErrorMessage(
  error: unknown,
  elapsedMs: number,
  mode: SearchProgressMode = "primary",
): string {
  const name =
    error && typeof error === "object" && "name" in error
      ? String((error as { name: unknown }).name)
      : "";
  const isAbort = name === "AbortError" || name === "TimeoutError";
  // Never show “check your connection” after a long WIP wait — that was just
  // a thorough search/Find similar that got interrupted.
  if (!isAbort && elapsedMs < SHORT_NETWORK_BLIP_MS) {
    return "Couldn’t reach GiftGuru360 — check your connection and try again.";
  }
  if (mode === "similar") {
    return isAbort || elapsedMs >= DEEP_HUNT_INTERRUPT_MS
      ? "Find similar was still working when the request stopped. Try again — nearby picks are allowed to take many minutes."
      : "We were still finding similar gifts when the request stopped. Give it another try — this wasn’t a quick miss.";
  }
  return isAbort || elapsedMs >= DEEP_HUNT_INTERRUPT_MS
    ? "That specific search was still working when the request stopped. Try again — detailed gift hunts are allowed to take many minutes."
    : "We were still searching when the request stopped. Give it another try — this wasn’t a quick miss.";
}

/** Gate/API sometimes returns snake_case codes — never show those raw. */
function isOpaqueErrorCode(value: string): boolean {
  return /^[a-z0-9_]+$/i.test(value.trim());
}

function giftsHttpErrorMessage(
  response: Response,
  data: { error?: string; reason?: string } | null,
  elapsedMs: number,
  mode: SearchProgressMode = "primary",
): string {
  const raw = (data?.error || data?.reason || "").trim();
  const lower = raw.toLowerCase();

  if (
    response.status === 401 ||
    lower === "sign_in_required" ||
    lower === "unauthorized"
  ) {
    // Gift search itself is public; this can still appear if a proxy gates the app.
    return "Couldn’t start that search — refresh and try again.";
  }
  if (response.status === 403 || lower === "not_a_person") {
    return "Couldn’t start that search — refresh and try again.";
  }
  if (response.status === 429) {
    if (lower === "daily_spend_cap" || /budget|\$2|tomorrow/i.test(raw)) {
      return raw && !isOpaqueErrorCode(raw)
        ? raw
        : "GiftGuru360 hit today’s free search budget. Please try again tomorrow.";
    }
    return raw && !isOpaqueErrorCode(raw)
      ? raw
      : "You’re searching a little fast — wait a moment and try again.";
  }
  if (
    response.status >= 500 ||
    response.status === 408 ||
    response.status === 499
  ) {
    if (elapsedMs >= SHORT_NETWORK_BLIP_MS) {
      return searchWaitErrorMessage(
        { name: "TimeoutError" },
        elapsedMs,
        mode,
      );
    }
    return data?.error && !isOpaqueErrorCode(data.error)
      ? data.error
      : "Something went wrong finding gifts. Try again.";
  }
  if (raw && !isOpaqueErrorCode(raw)) return raw;
  return "Couldn’t find gifts right now.";
}

/** Moving gift box so waiting for invent/search clearly feels in progress. */
function SearchingGiftBox() {
  return (
    <div className="gift-loader" aria-hidden="true">
      <div className="gift-loader__bob">
        <svg
          className="gift-loader__svg"
          viewBox="0 0 64 64"
          width="56"
          height="56"
          fill="none"
        >
          <rect
            className="gift-loader__box"
            x="10"
            y="28"
            width="44"
            height="28"
            rx="4"
            fill="currentColor"
          />
          <rect
            className="gift-loader__lid"
            x="8"
            y="20"
            width="48"
            height="10"
            rx="3"
            fill="currentColor"
          />
          <rect
            className="gift-loader__ribbon-v"
            x="29"
            y="20"
            width="6"
            height="36"
            rx="1.5"
            fill="var(--champagne)"
          />
          <rect
            className="gift-loader__ribbon-h"
            x="10"
            y="34"
            width="44"
            height="6"
            rx="1.5"
            fill="var(--champagne)"
          />
          <path
            className="gift-loader__bow"
            d="M32 20c-4-6-12-7-14-3 3 1 7 3 14 3 7 0 11-2 14-3-2-4-10-3-14 3Z"
            fill="var(--champagne)"
          />
        </svg>
      </div>
      <span className="gift-loader__spark gift-loader__spark--a" />
      <span className="gift-loader__spark gift-loader__spark--b" />
    </div>
  );
}

function useStagedSearchProgress(active: boolean, mode: SearchProgressMode) {
  const [elapsedMs, setElapsedMs] = useState(0);
  const steps = progressStepsFor(mode);

  useEffect(() => {
    if (!active) {
      setElapsedMs(0);
      return;
    }
    setElapsedMs(0);
    const started = Date.now();
    const id = window.setInterval(() => {
      setElapsedMs(Date.now() - started);
    }, 400);
    return () => window.clearInterval(id);
  }, [active, mode]);

  let current = steps[0];
  for (const step of steps) {
    if (elapsedMs >= step.afterMs) current = step;
  }
  const stepIndex = Math.max(
    0,
    steps.findIndex((step) => step.label === current.label),
  );
  const lastStepAt = steps[steps.length - 1]?.afterMs ?? 0;
  const pastLastStep = elapsedMs >= lastStepAt;
  let detail = current.detail;
  if (mode === "primary" && pastLastStep && PRIMARY_LATE_WIP_DETAILS.length) {
    const tick = Math.floor((elapsedMs - lastStepAt) / 18_000);
    detail =
      PRIMARY_LATE_WIP_DETAILS[tick % PRIMARY_LATE_WIP_DETAILS.length] ||
      current.detail;
  }
  if (mode === "similar" && pastLastStep && SIMILAR_LATE_WIP_DETAILS.length) {
    const tick = Math.floor((elapsedMs - lastStepAt) / 16_000);
    detail =
      SIMILAR_LATE_WIP_DETAILS[tick % SIMILAR_LATE_WIP_DETAILS.length] ||
      current.detail;
  }

  // Keep the bar creeping during long niche waits so it never looks frozen.
  const barPct = Math.min(
    96,
    10 +
      (stepIndex / Math.max(steps.length - 1, 1)) * 62 +
      Math.min(18, elapsedMs / 8_000) +
      (pastLastStep ? Math.min(8, (elapsedMs - lastStepAt) / 20_000) : 0),
  );

  return {
    elapsedMs,
    label: current.label,
    detail,
    stepIndex,
    stepCount: steps.length,
    pastLastStep,
    barPct,
  };
}

function SearchProgressStatus({
  active,
  mode,
}: {
  active: boolean;
  mode: SearchProgressMode;
}) {
  const progress = useStagedSearchProgress(active, mode);
  if (!active) return null;

  const clock = formatElapsedClock(progress.elapsedMs);

  return (
    <div
      className={
        progress.pastLastStep
          ? "search-progress search-progress--long fade mt-5"
          : "search-progress fade mt-5"
      }
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <SearchingGiftBox />
      <div className="min-w-0 flex-1">
        <p className="text-sm tracking-[0.14em] text-champagne uppercase">
          Still working · {clock}
        </p>
        <p className="mt-1.5 font-[family-name:var(--font-fraunces)] text-xl text-foam sm:text-2xl">
          {progress.label}…
        </p>
        <p className="mt-2 text-sm leading-relaxed text-text-muted sm:text-[0.95rem]">
          {progress.detail}
        </p>
        <div
          className="search-progress__track mt-4"
          aria-hidden="true"
        >
          <div
            className={
              progress.pastLastStep
                ? "search-progress__bar search-progress__bar--indeterminate"
                : "search-progress__bar"
            }
            style={{ width: `${progress.barPct}%` }}
          />
        </div>
      </div>
    </div>
  );
}

function formatPrice(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);
}

function ProductThumb({ imageUrl }: { imageUrl: string | null }) {
  const [failed, setFailed] = useState(false);
  // Photos are nice-to-have: missing or broken URLs → no thumb, text-only card.
  if (!imageUrl || failed) return null;

  return (
    <div className="product-thumb">
      <img
        src={imageUrl}
        alt=""
        width={72}
        height={72}
        loading="lazy"
        decoding="async"
        className="product-thumb__img"
        onError={() => setFailed(true)}
      />
    </div>
  );
}

function combineQuery(base: string, details: string): string {
  const a = base.trim();
  const b = details.trim();
  if (!b) return a;
  if (!a) return b;
  return `${a}. Extra details: ${b}`;
}

function signalFromCard(
  idea: GiftResultIdea,
  vote: FeedbackVote,
): TasteMemorySignal {
  return {
    vote,
    title: idea.name,
    brand: extractBrandHint(idea.name),
    category: idea.category || "",
    primaryAngle: idea.primaryAngle || "",
    whySnippet: idea.whyItFits || "",
    sourceGiftId: idea.id,
    titleKey: feedbackTitleKey(idea.name),
  };
}

export function GiftSearch() {
  const inputId = useId();
  const detailsId = useId();
  const searchParams = useSearchParams();
  /** Last People → Find gifts URL key (`person::q`) so switches re-search. */
  const profileSearchKeyRef = useRef<string | null>(null);
  const [query, setQuery] = useState("");
  const [details, setDetails] = useState("");
  const [loading, setLoading] = useState(false);
  const [expanding, setExpanding] = useState(false);
  const [progressMode, setProgressMode] =
    useState<SearchProgressMode>("primary");
  const [similarLoadingId, setSimilarLoadingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<GiftSearchResult | null>(null);
  const [baseQuery, setBaseQuery] = useState("");
  /** Accumulated steers from the results footer — never replace baseQuery. */
  const [modifiers, setModifiers] = useState<string[]>([]);
  const [modifierDraft, setModifierDraft] = useState("");
  const [page, setPage] = useState(1);
  const [saveIdea, setSaveIdea] = useState<GiftResultIdea | null>(null);
  const [preferredPersonId, setPreferredPersonId] = useState("");
  /** When false, Next / Load more stops requesting more batches. */
  const [canExpandMore, setCanExpandMore] = useState(true);
  /** Last Find-similar seed so expand stays in the same genre. */
  const [similarSeed, setSimilarSeed] = useState<GiftResultIdea | null>(null);
  /** Same-session thumbs (and hydrated persisted votes) keyed by title. */
  const [voteByTitle, setVoteByTitle] = useState<Record<string, FeedbackVote>>(
    {},
  );
  const [sessionSignals, setSessionSignals] = useState<TasteMemorySignal[]>([]);
  const [feedbackBusyKey, setFeedbackBusyKey] = useState<string | null>(null);
  /** True only after the shopper explicitly chooses the starter catalog. */
  const [usingSampleFallback, setUsingSampleFallback] = useState(false);

  const sessionSignalsRef = useRef(sessionSignals);
  sessionSignalsRef.current = sessionSignals;
  const preferredPersonIdRef = useRef(preferredPersonId);
  preferredPersonIdRef.current = preferredPersonId;
  const modifiersRef = useRef(modifiers);
  modifiersRef.current = modifiers;
  const modifierInputId = useId();

  const likedTitles = sessionSignals
    .filter((s) => s.vote === "up")
    .map((s) => s.title);
  const dislikedTitles = sessionSignals
    .filter((s) => s.vote === "down")
    .map((s) => s.title);

  function clearTasteUiForPersonSwitch() {
    setVoteByTitle({});
    setSessionSignals([]);
    sessionSignalsRef.current = [];
  }

  async function runSearch(
    nextQuery: string,
    options?: {
      forceResults?: boolean;
      similarTo?: GiftResultIdea;
      personId?: string;
      allowSampleFallback?: boolean;
      /** Replace session thumbs when switching to a different saved person. */
      resetTasteMemory?: boolean;
      /** Override accumulated steers for this request (default: current list). */
      modifiers?: string[];
      /** Drop steers — used on a fresh typed search or person switch. */
      clearModifiers?: boolean;
    },
  ) {
    const trimmed = nextQuery.trim();
    const similarTo = options?.similarTo;
    const linkedPersonId =
      options?.personId ?? preferredPersonIdRef.current ?? "";
    const nextModifiers = options?.clearModifiers
      ? []
      : sanitizeModifiers(
          options?.modifiers !== undefined
            ? options.modifiers
            : modifiersRef.current,
        );

    if (!similarTo && !trimmed) {
      setError("Tell me a little about who you’re shopping for.");
      return;
    }

    if (trimmed.length > 800) {
      setError("Keep your request under 800 characters.");
      return;
    }

    if (options?.resetTasteMemory) {
      clearTasteUiForPersonSwitch();
    } else if (
      linkedPersonId &&
      preferredPersonIdRef.current &&
      linkedPersonId !== preferredPersonIdRef.current
    ) {
      clearTasteUiForPersonSwitch();
    }

    if (options?.clearModifiers || options?.modifiers !== undefined) {
      setModifiers(nextModifiers);
      modifiersRef.current = nextModifiers;
      if (options?.clearModifiers) setModifierDraft("");
    }

    setLoading(true);
    setExpanding(false);
    if (similarTo) {
      setSimilarLoadingId(similarTo.id);
      setSimilarSeed(similarTo);
      setProgressMode("similar");
    } else if (options?.allowSampleFallback || options?.forceResults) {
      setProgressMode(result?.status === "unavailable" ? "retry" : "primary");
      setSimilarSeed(null);
    } else {
      setProgressMode("primary");
      setSimilarSeed(null);
    }
    setError(null);
    setCanExpandMore(true);
    const sampleOptIn = options?.allowSampleFallback === true;
    setUsingSampleFallback(sampleOptIn);

    requestAnimationFrame(() => {
      document.getElementById("search-progress")?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    });

    const waitStarted = Date.now();
    const waitMode: SearchProgressMode = similarTo ? "similar" : "primary";
    const controller = new AbortController();
    const killTimer = window.setTimeout(
      () => controller.abort(),
      SEARCH_CLIENT_TIMEOUT_MS,
    );
    try {
      const response = await fetch("/api/gifts", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/x-ndjson, application/json",
        },
        signal: controller.signal,
        body: JSON.stringify({
          // Always send the base brief — modifiers ride separately so the
          // person profile / original search context is never overwritten.
          query: trimmed || similarTo?.name || "",
          forceResults: options?.forceResults === true,
          allowSampleFallback: sampleOptIn,
          personId: linkedPersonId || undefined,
          modifiers: nextModifiers.length ? nextModifiers : undefined,
          sessionFeedback: linkedPersonId
            ? undefined
            : sessionSignalsRef.current,
          // Seed from the idea itself (title / why / category / price). A Buy
          // PDP URL is optional — Find similar must still work without one.
          similarTo: similarTo
            ? {
                id: similarTo.id,
                name: similarTo.name,
                category: similarTo.category,
                priceApprox: similarTo.priceApprox,
                whyItFits: similarTo.whyItFits,
                ...(similarTo.url ? { url: similarTo.url } : {}),
              }
            : undefined,
        }),
      });
      const parsed = await readGiftsApiResponse(response, {
        signal: controller.signal,
        onPartial: (partial) => {
          // Show ideas as soon as the stream has a usable page — keep WIP if
          // a final upgrade arrives.
          if (partial.status === "results" && partial.ideas.length) {
            setResult(partial);
            setPage(1);
            setError(null);
          }
        },
      });
      if (!parsed.ok) {
        setResult(null);
        setPage(1);
        setError(
          !response.ok
            ? giftsHttpErrorMessage(
                response,
                parsed.data,
                Date.now() - waitStarted,
                waitMode,
              )
            : searchWaitErrorMessage(
                parsed.parseError ?? new Error("stream"),
                Date.now() - waitStarted,
                waitMode,
              ),
        );
        return;
      }
      const data = parsed.data;

      if (!response.ok) {
        setResult(null);
        setPage(1);
        setError(
          giftsHttpErrorMessage(
            response,
            data,
            Date.now() - waitStarted,
            waitMode,
          ),
        );
        return;
      }

      setResult(data);
      setPage(1);
      if (data.status === "results" && data.provider === "sample") {
        setUsingSampleFallback(true);
      } else if (data.status === "results" && data.provider === "ai") {
        setUsingSampleFallback(false);
      }
      setCanExpandMore(
        data.status === "results" && data.moreAvailable !== false,
      );
      if (data.status === "unavailable") {
        setCanExpandMore(false);
      }
      if (data.feedbackByTitle) {
        // For a linked person, replace (don't merge) so prior person thumbs
        // never linger in the UI / expand likedTitles.
        if (linkedPersonId) {
          setVoteByTitle({ ...data.feedbackByTitle });
          if (data.status === "results" && data.ideas?.length) {
            const nextSignals: TasteMemorySignal[] = [];
            for (const idea of data.ideas) {
              const key = feedbackTitleKey(idea.name);
              const vote = data.feedbackByTitle?.[key];
              if (!vote || !key) continue;
              nextSignals.push(signalFromCard(idea, vote));
            }
            setSessionSignals(nextSignals.slice(-40));
          } else {
            setSessionSignals([]);
          }
        } else {
          setVoteByTitle((prev) => ({ ...prev, ...data.feedbackByTitle }));
          if (data.status === "results" && data.ideas?.length) {
            setSessionSignals((prev) => {
              const byKey = new Map(
                prev.map((s) => [s.titleKey || feedbackTitleKey(s.title), s]),
              );
              for (const idea of data.ideas) {
                const key = feedbackTitleKey(idea.name);
                const vote = data.feedbackByTitle?.[key];
                if (!vote || !key) continue;
                byKey.set(key, signalFromCard(idea, vote));
              }
              return Array.from(byKey.values()).slice(-40);
            });
          }
        }
      } else if (linkedPersonId && options?.resetTasteMemory) {
        setVoteByTitle({});
        setSessionSignals([]);
      }
      if (data.status === "needs_clarification") {
        setBaseQuery(trimmed);
        setDetails("");
      } else if (!similarTo) {
        setQuery(trimmed);
        setBaseQuery(trimmed);
      }

      requestAnimationFrame(() => {
        document.getElementById("gift-results")?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      });
    } catch (error) {
      setResult(null);
      setPage(1);
      setError(
        searchWaitErrorMessage(error, Date.now() - waitStarted, waitMode),
      );
    } finally {
      window.clearTimeout(killTimer);
      setLoading(false);
      setSimilarLoadingId(null);
    }
  }

  const runSearchRef = useRef(runSearch);
  runSearchRef.current = runSearch;

  // Landing from People → “Find gifts”: seed the box and search whenever
  // q/person in the URL changes (so switching people never reuses old results).
  useEffect(() => {
    const q = searchParams.get("q")?.trim() ?? "";
    if (!q) return;
    const person = searchParams.get("person")?.trim() ?? "";
    const searchKey = `${person}::${q}`;
    if (profileSearchKeyRef.current === searchKey) return;
    profileSearchKeyRef.current = searchKey;
    setQuery(q);
    if (person) {
      setPreferredPersonId(person);
      preferredPersonIdRef.current = person;
      void runSearchRef.current(q, {
        personId: person,
        resetTasteMemory: true,
        clearModifiers: true,
      });
      return;
    }
    void runSearchRef.current(q, { clearModifiers: true });
  }, [searchParams]);

  function findSimilar(idea: GiftResultIdea) {
    void runSearch(baseQuery || query, { similarTo: idea });
  }

  async function loadMoreIdeas() {
    if (loading || expanding || !result || result.status !== "results") return;
    if (!canExpandMore) return;

    const searchQuery = (baseQuery || query).trim();
    if (!searchQuery && !result.similarTo) {
      setError("Tell me a little about who you’re shopping for.");
      return;
    }

    setProgressMode("expand");
    setExpanding(true);
    setError(null);

    const waitStarted = Date.now();
    const controller = new AbortController();
    const killTimer = window.setTimeout(
      () => controller.abort(),
      SEARCH_CLIENT_TIMEOUT_MS,
    );
    try {
      const excludeIdeas = result.ideas.map((idea) => ({
        id: idea.id,
        name: idea.name,
        url: idea.url,
      }));
      const seed = result.similarTo ? similarSeed : null;
      const linkedPersonId = preferredPersonIdRef.current || "";

      const response = await fetch("/api/gifts", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/x-ndjson, application/json",
        },
        signal: controller.signal,
        body: JSON.stringify({
          query: searchQuery || seed?.name || result.similarTo?.name || "",
          expand: true,
          forceResults: true,
          allowSampleFallback: usingSampleFallback,
          excludeIdeas,
          dislikedTitles,
          likedTitles,
          modifiers: modifiersRef.current.length
            ? modifiersRef.current
            : undefined,
          personId: linkedPersonId || undefined,
          sessionFeedback: linkedPersonId
            ? undefined
            : sessionSignalsRef.current,
          similarTo:
            result.similarTo && seed
              ? {
                  id: seed.id,
                  name: seed.name,
                  category: seed.category,
                  priceApprox: seed.priceApprox,
                  whyItFits: seed.whyItFits,
                  ...(seed.url ? { url: seed.url } : {}),
                }
              : result.similarTo
                ? {
                    id: result.similarTo.id,
                    name: result.similarTo.name,
                  }
                : undefined,
        }),
      });
      const parsed = await readGiftsApiResponse(response, {
        signal: controller.signal,
      });
      if (!parsed.ok) {
        setError(
          !response.ok
            ? giftsHttpErrorMessage(
                response,
                parsed.data,
                Date.now() - waitStarted,
              )
            : searchWaitErrorMessage(
                parsed.parseError ?? new Error("stream"),
                Date.now() - waitStarted,
              ),
        );
        return;
      }
      const data = parsed.data;

      if (!response.ok) {
        const message = giftsHttpErrorMessage(
          response,
          data,
          Date.now() - waitStarted,
        );
        setError(
          message === "Couldn’t find gifts right now."
            ? "Couldn’t find more ideas right now."
            : message,
        );
        return;
      }

      if (data.status !== "results") {
        // Expand must never flip back to clarifying / unavailable recycle.
        setCanExpandMore(false);
        setError(
          data.status === "unavailable"
            ? data.note ||
                "Couldn’t invent more personalized ideas right now — try again in a moment."
            : "Couldn’t find more ideas without more detail — try refining your search.",
        );
        return;
      }

      const existingKeys = new Set(
        result.ideas.map((idea) => `${idea.id}::${idea.name.toLowerCase()}`),
      );
      const fresh = data.ideas.filter((idea) => {
        const key = `${idea.id}::${idea.name.toLowerCase()}`;
        if (existingKeys.has(key)) return false;
        existingKeys.add(key);
        return true;
      });

      if (!fresh.length) {
        setCanExpandMore(false);
        setResult({
          ...result,
          moreAvailable: false,
          note: data.note || result.note,
        });
        return;
      }

      const mergedIdeas = [...result.ideas, ...fresh];
      const nextPage = Math.floor(result.ideas.length / PAGE_SIZE) + 1;
      setResult({
        ...result,
        ideas: mergedIdeas,
        provider: data.provider || result.provider,
        note: data.note || result.note,
        moreAvailable: data.moreAvailable !== false,
        expanded: true,
      });
      setCanExpandMore(data.moreAvailable !== false);
      if (data.feedbackByTitle) {
        setVoteByTitle((prev) => ({ ...prev, ...data.feedbackByTitle }));
      }
      setPage(nextPage);
      requestAnimationFrame(() => {
        document.getElementById("gift-results")?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      });
    } catch (error) {
      setError(searchWaitErrorMessage(error, Date.now() - waitStarted));
    } finally {
      window.clearTimeout(killTimer);
      setExpanding(false);
    }
  }

  async function setIdeaVote(idea: GiftResultIdea, next: FeedbackVote | null) {
    const key = feedbackTitleKey(idea.name);
    if (!key) return;
    const previous = voteByTitle[key] ?? null;
    setFeedbackBusyKey(key);

    // Optimistic UI + session memory (works without a saved person).
    setVoteByTitle((prev) => {
      const copy = { ...prev };
      if (!next) delete copy[key];
      else copy[key] = next;
      return copy;
    });
    setSessionSignals((prev) => {
      const without = prev.filter(
        (s) => (s.titleKey || feedbackTitleKey(s.title)) !== key,
      );
      if (!next) return without;
      return [...without, signalFromCard(idea, next)].slice(-40);
    });

    try {
      if (preferredPersonId) {
        const response = await fetch("/api/feedback", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            personId: preferredPersonId,
            vote: next ?? "clear",
            idea: {
              id: idea.id,
              name: idea.name,
              category: idea.category,
              primaryAngle: idea.primaryAngle,
              whyItFits: idea.whyItFits,
            },
          }),
        });
        const data = (await response.json()) as { error?: string };
        if (!response.ok) {
          // Roll back optimistic state.
          setVoteByTitle((prev) => {
            const copy = { ...prev };
            if (!previous) delete copy[key];
            else copy[key] = previous;
            return copy;
          });
          setError(data.error || "Couldn’t save that thumbs vote.");
        }
      }
    } catch {
      setVoteByTitle((prev) => {
        const copy = { ...prev };
        if (!previous) delete copy[key];
        else copy[key] = previous;
        return copy;
      });
      setError("Network hiccup — thumbs not saved.");
    } finally {
      setFeedbackBusyKey(null);
    }
  }

  function onThumbClick(idea: GiftResultIdea, vote: FeedbackVote) {
    const key = feedbackTitleKey(idea.name);
    const current = voteByTitle[key];
    void setIdeaVote(idea, current === vote ? null : vote);
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Fresh typed search without a linked person — clear person link and prior
    // person thumbs so they don't steer a new free-text search.
    if (preferredPersonIdRef.current) {
      clearTasteUiForPersonSwitch();
    }
    setPreferredPersonId("");
    preferredPersonIdRef.current = "";
    void runSearch(query, { clearModifiers: true });
  }

  function onModifierSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const draft = modifierDraft.trim();
    if (!draft) {
      setError("Add a steer like “more sports” or “more coffee things”.");
      return;
    }
    const searchQuery = (baseQuery || query).trim();
    if (!searchQuery) {
      setError("Tell me a little about who you’re shopping for.");
      return;
    }
    const next = appendModifier(modifiersRef.current, draft);
    setModifierDraft("");
    // Re-search with the same base brief + accumulated steers (not expand).
    void runSearch(searchQuery, {
      forceResults: true,
      modifiers: next,
      personId: preferredPersonIdRef.current || undefined,
    });
  }

  function removeModifier(index: number) {
    const next = modifiers.filter((_, i) => i !== index);
    const searchQuery = (baseQuery || query).trim();
    if (!searchQuery) {
      setModifiers(next);
      modifiersRef.current = next;
      return;
    }
    void runSearch(searchQuery, {
      forceResults: true,
      modifiers: next,
      personId: preferredPersonIdRef.current || undefined,
    });
  }

  function clearAllModifiers() {
    const searchQuery = (baseQuery || query).trim();
    if (!searchQuery) {
      setModifiers([]);
      modifiersRef.current = [];
      setModifierDraft("");
      return;
    }
    void runSearch(searchQuery, {
      forceResults: true,
      clearModifiers: true,
      personId: preferredPersonIdRef.current || undefined,
    });
  }

  function onClarifySubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const richer = combineQuery(baseQuery || query, details);
    if (!details.trim()) {
      setError("Add a couple of details from the prompts above, then search again.");
      return;
    }
    setQuery(richer);
    void runSearch(richer, { clearModifiers: true });
  }

  const clarifying =
    result?.status === "needs_clarification" &&
    Array.isArray(result.clarifyingQuestions) &&
    result.clarifyingQuestions.length > 0;
  // Empty "results" with no ideas is a bug-shaped response — treat like
  // unavailable so shoppers get Retry instead of a blank "No strong matches".
  const unavailable =
    result?.status === "unavailable" ||
    (result?.status === "results" &&
      Array.isArray(result.ideas) &&
      result.ideas.length === 0);

  const totalIdeas =
    result?.status === "results" && !unavailable ? result.ideas.length : 0;
  const totalPages = Math.max(1, Math.ceil(totalIdeas / PAGE_SIZE));
  const safePage = Math.min(Math.max(page, 1), totalPages);
  const pageStart = totalIdeas ? (safePage - 1) * PAGE_SIZE : 0;
  const pageIdeas =
    result?.status === "results"
      ? result.ideas.slice(pageStart, pageStart + PAGE_SIZE)
      : [];
  const onLastLoadedPage = safePage >= totalPages;
  const busy = loading || expanding;
  const rangeLabel =
    totalIdeas === 0
      ? null
      : totalIdeas === 1
        ? "Showing 1 idea"
        : `Showing ${pageStart + 1}–${Math.min(pageStart + PAGE_SIZE, totalIdeas)} of ${totalIdeas}${
            canExpandMore ? "+" : ""
          }`;

  function goToPage(next: number) {
    const clamped = Math.min(Math.max(next, 1), totalPages);
    setPage(clamped);
    requestAnimationFrame(() => {
      document.getElementById("gift-results")?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    });
  }

  function onNext() {
    if (!onLastLoadedPage) {
      goToPage(safePage + 1);
      return;
    }
    if (canExpandMore && !busy) {
      void loadMoreIdeas();
    }
  }

  return (
    <>
      <section className="relative isolate flex min-h-[100svh] flex-col overflow-hidden">
        <div className="atmosphere" aria-hidden="true">
          <div className="atmosphere__wash" />
          <div className="atmosphere__ribbons" />
          <div className="atmosphere__glow" />
          <div className="atmosphere__grain" />
          <svg
            className="absolute bottom-[-8%] right-[-6%] h-[62%] w-[68%] opacity-35"
            viewBox="0 0 640 640"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <rect
              x="170"
              y="210"
              width="300"
              height="260"
              rx="28"
              stroke="rgba(212,176,122,0.55)"
              strokeWidth="2"
              fill="rgba(20,48,40,0.35)"
            />
            <path
              d="M170 320h300M320 210v260"
              stroke="rgba(242,246,243,0.35)"
              strokeWidth="10"
              strokeLinecap="round"
            />
            <path
              d="M292 210c18-46 58-46 76 0"
              stroke="rgba(212,176,122,0.7)"
              strokeWidth="8"
              strokeLinecap="round"
              fill="none"
            />
            <circle cx="450" cy="170" r="54" fill="rgba(111,155,134,0.18)" />
            <circle cx="180" cy="430" r="36" fill="rgba(212,176,122,0.12)" />
          </svg>
        </div>

        <SiteHeader active="search" />

        <div className="relative z-10 mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-5 pb-16 pt-10 sm:px-8">
          <p className="rise font-[family-name:var(--font-fraunces)] text-[clamp(2.75rem,9vw,5.5rem)] leading-[0.92] tracking-[-0.03em] text-foam">
            GiftGuru360
          </p>
          <h1 className="rise rise-delay-1 mt-5 max-w-xl font-[family-name:var(--font-fraunces)] text-[clamp(1.45rem,3.6vw,2.15rem)] leading-snug text-foam">
            Describe the person. We’ll suggest the gift.
          </h1>
          <p className="rise rise-delay-2 mt-4 max-w-lg text-base leading-relaxed text-text-muted sm:text-lg">
            Type who it’s for, the occasion, a budget, and what they love — in everyday
            language. If that’s thin, we’ll ask a few quick questions first.
          </p>

          <form
            onSubmit={onSubmit}
            className="rise rise-delay-3 search-shell mt-9 rounded-[1.4rem] p-3 sm:p-4"
          >
            <label htmlFor={inputId} className="sr-only">
              Gift request
            </label>
            <textarea
              id={inputId}
              name="query"
              rows={3}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Example: birthday gift for my dad under $100 who loves golf and coffee"
              className="w-full resize-none bg-transparent px-3 py-2 text-base leading-relaxed text-foam outline-none placeholder:text-text-muted/70 sm:text-[1.05rem]"
            />
            <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-col gap-2 sm:flex-row sm:gap-4">
                <button
                  type="button"
                  className="text-left text-sm font-medium text-mist underline decoration-champagne/50 underline-offset-4 hover:text-champagne"
                  onClick={() => {
                    setQuery(EXAMPLE);
                  }}
                >
                  Try a specific example
                </button>
                <button
                  type="button"
                  className="text-left text-sm font-medium text-mist underline decoration-champagne/50 underline-offset-4 hover:text-champagne"
                  onClick={() => {
                    setQuery(GENERIC_EXAMPLE);
                  }}
                >
                  Try a vague one
                </button>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="cta-btn inline-flex h-12 items-center justify-center rounded-xl px-7 text-base"
              >
                {loading ? "Searching…" : "Find gift ideas"}
              </button>
            </div>
          </form>

          <div id="search-progress">
            <SearchProgressStatus
              active={loading && !expanding}
              mode={progressMode}
            />
          </div>

          {error ? (
            <p className="fade mt-4 text-sm text-[color:var(--danger)]" role="alert">
              {error}
            </p>
          ) : null}
        </div>
      </section>

      {result ? (
        <section
          id="gift-results"
          className="relative border-t border-white/10 bg-[linear-gradient(180deg,#0d221a_0%,#0b1c16_100%)] px-5 py-14 sm:px-8"
          aria-live="polite"
        >
          <div className="mx-auto max-w-5xl">
            {expanding ? (
              <div className="mb-8">
                <SearchProgressStatus active mode="expand" />
              </div>
            ) : null}
            {unavailable ? (
              <div className="fade max-w-2xl">
                <p className="text-sm tracking-[0.16em] text-champagne uppercase">
                  Personalized ideas unavailable
                </p>
                <h2 className="mt-2 font-[family-name:var(--font-fraunces)] text-3xl text-foam sm:text-4xl">
                  We couldn’t invent gifts for this person just now
                </h2>
                <p className="mt-4 text-base leading-relaxed text-text-muted">
                  {result.note ||
                    "Retry for AI ideas tailored to your details. We won’t quietly show the same starter catalog for every person."}
                </p>
                {result.unavailableReason ? (
                  <p className="mt-2 text-xs tracking-wide text-text-muted/80">
                    Reason code: {result.unavailableReason}
                    {result.unavailableDetail
                      ? ` · ${result.unavailableDetail}`
                      : ""}
                  </p>
                ) : null}
                <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
                  <button
                    type="button"
                    disabled={busy}
                    className="cta-btn inline-flex h-12 items-center justify-center rounded-xl px-7 text-base"
                    onClick={() => {
                      void runSearch(baseQuery || query, {
                        forceResults: true,
                        personId: preferredPersonId || undefined,
                      });
                    }}
                  >
                    {loading ? "Trying again…" : "Retry personalized ideas"}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    className="text-left text-sm font-medium text-mist underline decoration-champagne/50 underline-offset-4 hover:text-champagne"
                    onClick={() => {
                      void runSearch(baseQuery || query, {
                        forceResults: true,
                        allowSampleFallback: true,
                        personId: preferredPersonId || undefined,
                      });
                    }}
                  >
                    Show starter list instead (same for everyone)
                  </button>
                </div>
              </div>
            ) : clarifying ? (
              <div className="fade max-w-2xl">
                <p className="text-sm tracking-[0.16em] text-champagne uppercase">
                  A little more detail
                </p>
                <h2 className="mt-2 font-[family-name:var(--font-fraunces)] text-3xl text-foam sm:text-4xl">
                  Help us personalize this gift
                </h2>
                <p className="mt-4 text-base leading-relaxed text-text-muted">
                  {result.note ||
                    "A few thoughtful answers will lead to better, more personal ideas."}
                </p>

                <ol className="clarify-list mt-7 list-none space-y-3 p-0">
                  {result.clarifyingQuestions!.map((question, index) => (
                    <li
                      key={`${index}-${question.slice(0, 24)}`}
                      className="clarify-item fade"
                      style={{ animationDelay: `${0.06 * index}s` }}
                    >
                      <span className="clarify-item__num" aria-hidden="true">
                        {index + 1}
                      </span>
                      <p className="text-[0.98rem] leading-relaxed text-foam">{question}</p>
                    </li>
                  ))}
                </ol>

                <form
                  onSubmit={onClarifySubmit}
                  className="search-shell mt-8 rounded-[1.4rem] p-3 sm:p-4"
                >
                  <label htmlFor={detailsId} className="sr-only">
                    Extra details about the person
                  </label>
                  <textarea
                    id={detailsId}
                    name="details"
                    rows={4}
                    value={details}
                    onChange={(event) => setDetails(event.target.value)}
                    placeholder="Example: she loves gardening and cozy mornings, budget around $75, Mother’s Day, prefers practical keepsakes"
                    className="w-full resize-none bg-transparent px-3 py-2 text-base leading-relaxed text-foam outline-none placeholder:text-text-muted/70 sm:text-[1.05rem]"
                  />
                  <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <button
                      type="button"
                      className="text-left text-sm font-medium text-mist underline decoration-champagne/50 underline-offset-4 hover:text-champagne"
                      disabled={busy}
                      onClick={() => {
                        void runSearch(baseQuery || query, { forceResults: true });
                      }}
                    >
                      Show ideas anyway
                    </button>
                    <button
                      type="submit"
                      disabled={busy}
                      className="cta-btn inline-flex h-12 items-center justify-center rounded-xl px-7 text-base"
                    >
                      {loading ? "Finding ideas…" : "Search with these details"}
                    </button>
                  </div>
                </form>
              </div>
            ) : (
              <>
                <div className="fade flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                  <div>
                    <p className="text-sm tracking-[0.16em] text-champagne uppercase">
                      {result.similarTo ? "Similar gifts" : "Gift ideas"}
                    </p>
                    <h2 className="mt-2 font-[family-name:var(--font-fraunces)] text-3xl text-foam sm:text-4xl">
                      {result.similarTo
                        ? totalIdeas
                          ? totalIdeas === 1
                            ? `1 idea like “${result.similarTo.name}”`
                            : `${totalIdeas} ideas like “${result.similarTo.name}”`
                          : `No close matches for “${result.similarTo.name}”`
                        : totalIdeas
                          ? totalIdeas === 1
                            ? "1 idea that fits"
                            : `${totalIdeas} ideas that fit`
                          : "No strong matches yet"}
                    </h2>
                    {rangeLabel ? (
                      <p className="mt-2 text-sm text-mist">
                        {rangeLabel}
                        {totalPages > 1
                          ? ` · Page ${safePage} of ${totalPages}${canExpandMore ? "+" : ""}`
                          : canExpandMore
                            ? " · more available"
                            : null}
                      </p>
                    ) : null}
                  </div>
                  <p className="max-w-sm text-sm text-text-muted">
                    {result.similarTo
                      ? result.provider === "sample"
                        ? "Nearby alternatives from GiftGuru360’s starter gift list — not the same item."
                        : "Nearby alternatives from your AI helper — not the same item."
                      : result.provider === "sample"
                        ? "Starter gift list (you chose this fallback — same small set for everyone, not AI-tailored)."
                        : "Picked with your connected AI helper."}{" "}
                    {preferredPersonId
                      ? "Thumbs remember for this person."
                      : "Thumbs steer this search session — save a person to remember later."}
                  </p>
                </div>

                {(result.parsed.occasion ||
                  result.parsed.recipient ||
                  result.parsed.budgetMax ||
                  result.parsed.likes.length > 0 ||
                  (result.parsed.avoidances &&
                    result.parsed.avoidances.length > 0) ||
                  modifiers.length > 0) && (
                  <p className="fade mt-5 text-sm text-mist">
                    Heard:{" "}
                    {[
                      result.parsed.occasion,
                      result.parsed.recipient ? `for ${result.parsed.recipient}` : null,
                      result.parsed.budgetMax
                        ? `under ${formatPrice(result.parsed.budgetMax)}`
                        : null,
                      result.parsed.likes.length
                        ? `likes ${result.parsed.likes.slice(0, 4).join(", ")}`
                        : null,
                      result.parsed.avoidances?.length
                        ? `avoid ${result.parsed.avoidances.slice(0, 3).join(", ")}`
                        : null,
                      modifiers.length
                        ? `steer ${modifiers.slice(0, 4).join("; ")}`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                )}

                <ul className="mt-8 grid list-none gap-4 p-0 sm:grid-cols-2">
                  {pageIdeas.map((idea, index) => {
                    const buyUrl = idea.url || null;
                    const hasBuy = Boolean(buyUrl);
                    const storeLabel =
                      idea.storeName ||
                      (buyUrl ? storeNameFromUrl(buyUrl) : null) ||
                      "the store";
                    const titleClass = hasBuy
                      ? "mt-2 font-[family-name:var(--font-fraunces)] text-xl leading-snug text-foam sm:text-2xl"
                      : "mt-2 font-[family-name:var(--font-fraunces)] text-[1.35rem] leading-snug text-foam sm:text-[1.65rem]";
                    const whyClass = hasBuy
                      ? "mt-2 text-[0.95rem] leading-relaxed text-text-muted sm:text-[0.98rem]"
                      : "mt-3 text-[1.02rem] leading-relaxed text-foam/90 sm:text-[1.05rem]";
                    return (
                    <li
                      key={`${idea.id}-${pageStart + index}`}
                      className={
                        hasBuy
                          ? "result-card result-card--shoppable fade p-5 sm:p-6"
                          : "result-card result-card--idea fade p-5 sm:p-6"
                      }
                      style={{ animationDelay: `${0.08 * index}s` }}
                    >
                      {hasBuy && buyUrl ? (
                        <a
                          href={buyUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="result-card__buy-hit flex gap-3.5 sm:gap-4"
                          aria-label={`Open product page for ${idea.name} at ${storeLabel}`}
                        >
                          <ProductThumb imageUrl={idea.imageUrl} />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-3">
                              <p className="text-xs tracking-[0.14em] text-sage uppercase">
                                {idea.category}
                              </p>
                              <p className="shrink-0 font-medium text-champagne">
                                ~{formatPrice(idea.priceApprox)}
                              </p>
                            </div>
                            <h3 className={titleClass}>{idea.name}</h3>
                            <p className={whyClass}>{idea.whyItFits}</p>
                          </div>
                        </a>
                      ) : (
                        <div className="flex gap-3.5 sm:gap-4">
                          <ProductThumb imageUrl={idea.imageUrl} />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-3">
                              <p className="text-xs tracking-[0.14em] text-sage uppercase">
                                {idea.category}
                              </p>
                              <p className="shrink-0 font-medium text-champagne">
                                ~{formatPrice(idea.priceApprox)}
                              </p>
                            </div>
                            <h3 className={titleClass}>{idea.name}</h3>
                            <p className={whyClass}>{idea.whyItFits}</p>
                            <p className="idea-lookup-hint mt-3 text-sm text-mist">
                              Look up this idea — search the brand and product details above.
                            </p>
                          </div>
                        </div>
                      )}
                      <div className="result-card__actions mt-4 flex flex-wrap items-center gap-2.5">
                            {hasBuy && buyUrl ? (
                              <a
                                href={buyUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="buy-link inline-flex h-11 items-center justify-center gap-2 rounded-xl px-5 text-sm font-medium"
                              >
                                Buy at {storeLabel}
                                <span aria-hidden="true">↗</span>
                              </a>
                            ) : null}
                            <button
                              type="button"
                              className="similar-btn inline-flex h-11 items-center justify-center rounded-xl px-4 text-sm font-medium"
                              disabled={busy}
                              onClick={() => findSimilar(idea)}
                            >
                              {similarLoadingId === idea.id
                                ? "Searching…"
                                : "Find similar"}
                            </button>
                            <button
                              type="button"
                              className="save-btn inline-flex h-11 items-center justify-center rounded-xl px-4 text-sm font-medium"
                              onClick={() => setSaveIdea(idea)}
                            >
                              Save to list
                            </button>
                            {(() => {
                              const titleKey = feedbackTitleKey(idea.name);
                              const vote = voteByTitle[titleKey];
                              const busy = feedbackBusyKey === titleKey;
                              return (
                                <div
                                  className="vote-group"
                                  role="group"
                                  aria-label={`Rate ${idea.name}`}
                                >
                                  <button
                                    type="button"
                                    className={
                                      vote === "up"
                                        ? "vote-btn vote-btn--up vote-btn--active"
                                        : "vote-btn vote-btn--up"
                                    }
                                    aria-pressed={vote === "up"}
                                    aria-label={
                                      vote === "up"
                                        ? "Remove thumbs up"
                                        : "Thumbs up — more like this"
                                    }
                                    title="More like this"
                                    disabled={busy}
                                    onClick={() => onThumbClick(idea, "up")}
                                  >
                                    <svg
                                      viewBox="0 0 24 24"
                                      width="18"
                                      height="18"
                                      fill="none"
                                      aria-hidden="true"
                                    >
                                      <path
                                        d="M8 10v10M8 20H5.5A1.5 1.5 0 014 18.5v-7A1.5 1.5 0 015.5 10H8m0 0l3.2-6.1A2 2 0 0113 3h.3a2.2 2.2 0 012.1 2.7L14.5 10H19a2 2 0 011.9 2.5l-1.2 5A2.5 2.5 0 0117.3 20H8"
                                        stroke="currentColor"
                                        strokeWidth="1.7"
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                      />
                                    </svg>
                                  </button>
                                  <button
                                    type="button"
                                    className={
                                      vote === "down"
                                        ? "vote-btn vote-btn--down vote-btn--active"
                                        : "vote-btn vote-btn--down"
                                    }
                                    aria-pressed={vote === "down"}
                                    aria-label={
                                      vote === "down"
                                        ? "Remove thumbs down"
                                        : "Thumbs down — less like this"
                                    }
                                    title="Less like this"
                                    disabled={busy}
                                    onClick={() => onThumbClick(idea, "down")}
                                  >
                                    <svg
                                      viewBox="0 0 24 24"
                                      width="18"
                                      height="18"
                                      fill="none"
                                      aria-hidden="true"
                                    >
                                      <path
                                        d="M16 14V4M16 4h2.5A1.5 1.5 0 0120 5.5v7A1.5 1.5 0 0118.5 14H16m0 0l-3.2 6.1A2 2 0 0111 21h-.3a2.2 2.2 0 01-2.1-2.7L9.5 14H5a2 2 0 01-1.9-2.5l1.2-5A2.5 2.5 0 016.7 4H16"
                                        stroke="currentColor"
                                        strokeWidth="1.7"
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                      />
                                    </svg>
                                  </button>
                                </div>
                              );
                            })()}
                      </div>
                    </li>
                    );
                  })}
                </ul>

                {totalIdeas > 0 ? (
                  <nav
                    className="pagination fade mt-10"
                    aria-label="Gift idea pages"
                  >
                    <button
                      type="button"
                      className="pagination__btn"
                      disabled={safePage <= 1 || busy}
                      onClick={() => goToPage(safePage - 1)}
                    >
                      Previous
                    </button>
                    {totalPages > 1 ? (
                      <div className="pagination__pages" role="list">
                        {Array.from({ length: totalPages }, (_, i) => i + 1).map(
                          (pageNum) => (
                            <button
                              key={pageNum}
                              type="button"
                              role="listitem"
                              className={
                                pageNum === safePage
                                  ? "pagination__page pagination__page--current"
                                  : "pagination__page"
                              }
                              aria-current={pageNum === safePage ? "page" : undefined}
                              aria-label={`Page ${pageNum}`}
                              disabled={busy}
                              onClick={() => goToPage(pageNum)}
                            >
                              {pageNum}
                            </button>
                          ),
                        )}
                      </div>
                    ) : null}
                    <button
                      type="button"
                      className="pagination__btn"
                      disabled={
                        busy || (onLastLoadedPage && !canExpandMore)
                      }
                      onClick={onNext}
                    >
                      {expanding
                        ? "Finding more…"
                        : onLastLoadedPage && canExpandMore
                          ? "Next · more ideas"
                          : "Next"}
                    </button>
                  </nav>
                ) : null}

                {totalIdeas > 0 && onLastLoadedPage && canExpandMore ? (
                  <div className="fade mt-6 flex justify-center">
                    <button
                      type="button"
                      className="load-more-btn inline-flex h-12 items-center justify-center rounded-xl px-7 text-sm font-medium"
                      disabled={busy}
                      onClick={() => void loadMoreIdeas()}
                    >
                      {expanding ? "Finding more ideas…" : "Load more ideas"}
                    </button>
                  </div>
                ) : null}

                {expanding ? (
                  <p className="fade mt-4 text-center text-sm text-mist" aria-live="polite">
                    Expanding the search for fresh ideas…
                  </p>
                ) : null}

                {totalIdeas > 0 ? (
                  <div className="modifier-box fade mt-10">
                    <p className="text-sm tracking-[0.14em] text-champagne uppercase">
                      Steer these results
                    </p>
                    <h3 className="mt-2 font-[family-name:var(--font-fraunces)] text-xl text-foam sm:text-2xl">
                      Want more of a certain vibe?
                    </h3>
                    <p className="mt-2 max-w-2xl text-sm leading-relaxed text-text-muted">
                      Add a short steer like “more things related to Sports” or
                      “more coffee things”. We’ll keep the person profile and
                      original search, and lean the next list toward what you
                      type.
                    </p>

                    {modifiers.length > 0 ? (
                      <div className="mt-4 flex flex-wrap items-center gap-2">
                        {modifiers.map((mod, index) => (
                          <button
                            key={`${index}-${mod}`}
                            type="button"
                            className="modifier-chip"
                            disabled={busy}
                            onClick={() => removeModifier(index)}
                            aria-label={`Remove steer: ${mod}`}
                            title="Remove this steer"
                          >
                            <span>{mod}</span>
                            <span aria-hidden="true">×</span>
                          </button>
                        ))}
                        <button
                          type="button"
                          className="text-sm font-medium text-mist underline decoration-champagne/50 underline-offset-4 hover:text-champagne"
                          disabled={busy}
                          onClick={() => clearAllModifiers()}
                        >
                          Clear steers
                        </button>
                      </div>
                    ) : null}

                    <form
                      onSubmit={onModifierSubmit}
                      className="search-shell mt-5 rounded-[1.4rem] p-3 sm:p-4"
                    >
                      <label htmlFor={modifierInputId} className="sr-only">
                        Steer toward more of
                      </label>
                      <textarea
                        id={modifierInputId}
                        name="modifier"
                        rows={2}
                        maxLength={MAX_MODIFIER_CHARS}
                        value={modifierDraft}
                        onChange={(event) =>
                          setModifierDraft(event.target.value)
                        }
                        placeholder='Example: more things related to Sports'
                        className="w-full resize-none bg-transparent px-3 py-2 text-base leading-relaxed text-foam outline-none placeholder:text-text-muted/70 sm:text-[1.05rem]"
                      />
                      <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <p className="text-xs text-text-muted">
                          Steers stack — each one adds on without forgetting the
                          brief above.
                        </p>
                        <button
                          type="submit"
                          disabled={busy}
                          className="cta-btn inline-flex h-12 items-center justify-center rounded-xl px-7 text-base"
                        >
                          {loading ? "Updating…" : "Apply steer"}
                        </button>
                      </div>
                    </form>
                  </div>
                ) : null}

                {!totalIdeas ? (
                  <p className="mt-6 text-text-muted">
                    Try adding an occasion, who it’s for, a budget, or a few likes.
                  </p>
                ) : null}
              </>
            )}
          </div>
        </section>
      ) : null}

      <footer className="border-t border-white/10 px-5 py-8 text-center text-sm text-text-muted sm:px-8">
        GiftGuru360 · thoughtful ideas from plain-language requests
      </footer>

      {saveIdea ? (
        <SaveToListDialog
          idea={saveIdea}
          open
          preferredPersonId={preferredPersonId || undefined}
          onClose={() => setSaveIdea(null)}
          onPersonLinked={(personId) => {
            setPreferredPersonId(personId);
            // Persist any same-session thumbs onto the newly linked person.
            const pending = sessionSignalsRef.current;
            if (!pending.length) return;
            void (async () => {
              for (const signal of pending) {
                try {
                  await fetch("/api/feedback", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      personId,
                      vote: signal.vote,
                      idea: {
                        id: signal.sourceGiftId || undefined,
                        name: signal.title,
                        category: signal.category,
                        primaryAngle: signal.primaryAngle,
                        whyItFits: signal.whySnippet,
                      },
                    }),
                  });
                } catch {
                  // Best-effort flush; later thumbs still persist.
                }
              }
            })();
          }}
        />
      ) : null}
    </>
  );
}
