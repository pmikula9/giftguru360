"use client";

import { FormEvent, useEffect, useId, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { SaveToListDialog } from "@/components/SaveToListDialog";
import { SiteHeader } from "@/components/SiteHeader";
import { PAGE_SIZE } from "@/lib/pagination";
import type { GiftResultIdea, GiftSearchResult } from "@/lib/types";

const EXAMPLE =
  "a christmas gift for my wife that is less than $900, she likes cashmere, china, european fashion";

const GENERIC_EXAMPLE = "gift for my mom";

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

export function GiftSearch() {
  const inputId = useId();
  const detailsId = useId();
  const searchParams = useSearchParams();
  const profileSearchStarted = useRef(false);
  const [query, setQuery] = useState("");
  const [details, setDetails] = useState("");
  const [loading, setLoading] = useState(false);
  const [expanding, setExpanding] = useState(false);
  const [similarLoadingId, setSimilarLoadingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<GiftSearchResult | null>(null);
  const [baseQuery, setBaseQuery] = useState("");
  const [page, setPage] = useState(1);
  const [saveIdea, setSaveIdea] = useState<GiftResultIdea | null>(null);
  const [preferredPersonId, setPreferredPersonId] = useState("");
  /** When false, Next / Load more stops requesting more batches. */
  const [canExpandMore, setCanExpandMore] = useState(true);
  /** Last Find-similar seed so expand stays in the same genre. */
  const [similarSeed, setSimilarSeed] = useState<GiftResultIdea | null>(null);
  /**
   * Person feedback titles (thumbs) when present — expand steers with these.
   * Empty until thumbs UI lands; expand still works without them.
   */
  const [likedTitles] = useState<string[]>([]);
  const [dislikedTitles] = useState<string[]>([]);

  async function runSearch(
    nextQuery: string,
    options?: { forceResults?: boolean; similarTo?: GiftResultIdea },
  ) {
    const trimmed = nextQuery.trim();
    const similarTo = options?.similarTo;

    if (!similarTo && !trimmed) {
      setError("Tell me a little about who you’re shopping for.");
      return;
    }

    if (trimmed.length > 800) {
      setError("Keep your request under 800 characters.");
      return;
    }

    setLoading(true);
    setExpanding(false);
    if (similarTo) {
      setSimilarLoadingId(similarTo.id);
      setSimilarSeed(similarTo);
    } else {
      setSimilarSeed(null);
    }
    setError(null);
    setCanExpandMore(true);

    try {
      const response = await fetch("/api/gifts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: trimmed || similarTo?.name || "",
          forceResults: options?.forceResults === true,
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
      const data = (await response.json()) as GiftSearchResult & { error?: string };

      if (!response.ok) {
        setResult(null);
        setPage(1);
        setError(
          data.error ||
            (response.status === 401
              ? "Sign in to search for gifts."
              : "Couldn’t find gifts right now."),
        );
        return;
      }

      setResult(data);
      setPage(1);
      setCanExpandMore(data.moreAvailable !== false);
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
    } catch {
      setResult(null);
      setPage(1);
      setError("Network hiccup — please try again.");
    } finally {
      setLoading(false);
      setSimilarLoadingId(null);
    }
  }

  const runSearchRef = useRef(runSearch);
  runSearchRef.current = runSearch;

  // Landing from People → “Find gifts”: seed the box and search once.
  useEffect(() => {
    if (profileSearchStarted.current) return;
    const q = searchParams.get("q")?.trim() ?? "";
    if (!q) return;
    profileSearchStarted.current = true;
    const person = searchParams.get("person")?.trim() ?? "";
    setQuery(q);
    if (person) setPreferredPersonId(person);
    void runSearchRef.current(q);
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

    setExpanding(true);
    setError(null);

    try {
      const excludeIdeas = result.ideas.map((idea) => ({
        id: idea.id,
        name: idea.name,
        url: idea.url,
      }));
      const seed = result.similarTo ? similarSeed : null;

      const response = await fetch("/api/gifts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: searchQuery || seed?.name || result.similarTo?.name || "",
          expand: true,
          forceResults: true,
          excludeIdeas,
          dislikedTitles,
          likedTitles,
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
      const data = (await response.json()) as GiftSearchResult & { error?: string };

      if (!response.ok) {
        setError(
          data.error ||
            (response.status === 401
              ? "Sign in to search for gifts."
              : "Couldn’t find more ideas right now."),
        );
        return;
      }

      if (data.status !== "results") {
        // Expand must never flip back to clarifying — treat as exhausted.
        setCanExpandMore(false);
        setError("Couldn’t find more ideas without more detail — try refining your search.");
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
      setPage(nextPage);
      requestAnimationFrame(() => {
        document.getElementById("gift-results")?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      });
    } catch {
      setError("Network hiccup — please try again.");
    } finally {
      setExpanding(false);
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPreferredPersonId("");
    void runSearch(query);
  }

  function onClarifySubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const richer = combineQuery(baseQuery || query, details);
    if (!details.trim()) {
      setError("Add a couple of details from the prompts above, then search again.");
      return;
    }
    setQuery(richer);
    void runSearch(richer);
  }

  const clarifying =
    result?.status === "needs_clarification" &&
    Array.isArray(result.clarifyingQuestions) &&
    result.clarifyingQuestions.length > 0;

  const totalIdeas = result?.status === "results" ? result.ideas.length : 0;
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
                {loading ? "Finding ideas…" : "Find gift ideas"}
              </button>
            </div>
          </form>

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
            {clarifying ? (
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
                        ? "Picked from GiftGuru360’s starter gift list."
                        : "Picked with your connected AI helper."}
                  </p>
                </div>

                {(result.parsed.occasion ||
                  result.parsed.recipient ||
                  result.parsed.budgetMax ||
                  result.parsed.likes.length > 0 ||
                  (result.parsed.avoidances &&
                    result.parsed.avoidances.length > 0)) && (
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
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                )}

                <ul className="mt-8 grid list-none gap-4 p-0 sm:grid-cols-2">
                  {pageIdeas.map((idea, index) => {
                    const hasBuy = Boolean(idea.url && idea.storeName);
                    return (
                    <li
                      key={`${idea.id}-${pageStart + index}`}
                      className={
                        hasBuy
                          ? "result-card fade p-5 sm:p-6"
                          : "result-card result-card--idea fade p-5 sm:p-6"
                      }
                      style={{ animationDelay: `${0.08 * index}s` }}
                    >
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
                          <h3
                            className={
                              hasBuy
                                ? "mt-2 font-[family-name:var(--font-fraunces)] text-xl leading-snug text-foam sm:text-2xl"
                                : "mt-2 font-[family-name:var(--font-fraunces)] text-[1.35rem] leading-snug text-foam sm:text-[1.65rem]"
                            }
                          >
                            {idea.name}
                          </h3>
                          <p
                            className={
                              hasBuy
                                ? "mt-2 text-[0.95rem] leading-relaxed text-text-muted sm:text-[0.98rem]"
                                : "mt-3 text-[1.02rem] leading-relaxed text-foam/90 sm:text-[1.05rem]"
                            }
                          >
                            {idea.whyItFits}
                          </p>
                          {!hasBuy ? (
                            <p className="idea-lookup-hint mt-3 text-sm text-mist">
                              Look up this idea — search the brand and product details above.
                            </p>
                          ) : null}
                          <div className="mt-4 flex flex-wrap items-center gap-2.5">
                            {hasBuy ? (
                              <a
                                href={idea.url as string}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="buy-link inline-flex h-11 items-center justify-center gap-2 rounded-xl px-5 text-sm font-medium"
                              >
                                Buy at {idea.storeName}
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
                          </div>
                        </div>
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
        />
      ) : null}
    </>
  );
}
