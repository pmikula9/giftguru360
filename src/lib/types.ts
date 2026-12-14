export type GiftIdea = {
  id: string;
  name: string;
  whyItFits: string;
  priceApprox: number;
  category: string;
  tags: string[];
  occasions: string[];
  recipients: string[];
  /**
   * Concrete retailer product-detail page (PDP / SKU) when available.
   * Omit or leave empty rather than using a search-results URL.
   */
  url?: string;
  /** Display name for the store (e.g. Nordstrom, Amazon). */
  storeName?: string;
  /** Optional HTTPS product photo when available — never required to show an idea. */
  imageUrl?: string;
};

export type ParsedGiftQuery = {
  raw: string;
  occasion?: string;
  recipient?: string;
  budgetMax?: number;
  likes: string[];
  /** Things the shopper asked to skip (e.g. "avoid candles"). */
  avoidances?: string[];
};

export type GiftResultIdea = {
  id: string;
  name: string;
  whyItFits: string;
  priceApprox: number;
  category: string;
  matchScore: number;
  /** Concrete product page URL, or null when none could be validated. */
  url: string | null;
  /** Store label when a product URL is present. */
  storeName: string | null;
  /**
   * Sanitized HTTPS product photo, or null when missing/invalid.
   * Nice-to-have only — UI shows a text-only card when null; never drops the idea.
   */
  imageUrl: string | null;
  /**
   * Optional taste/angle this idea primarily serves (from Grok or inferred).
   * Used for first-page taste-coverage ranking — never required to show a card.
   */
  primaryAngle?: string | null;
};

export type GiftSearchStatus =
  | "results"
  | "needs_clarification"
  /** AI missing/failed — do not silently recycle the starter catalog. */
  | "unavailable";

export type SimilarGiftSeed = {
  id?: string;
  name: string;
  category?: string;
  priceApprox?: number;
  whyItFits?: string;
  /**
   * Optional product-detail URL when known. Find similar must still work when
   * this is missing — seed from name / whyItFits / category / price instead.
   */
  url?: string;
};

export type GiftSearchResult = {
  /** Whether we returned gift ideas, need more detail, or AI is unavailable. */
  status: GiftSearchStatus;
  ideas: GiftResultIdea[];
  parsed: ParsedGiftQuery;
  provider: "sample" | "ai";
  note?: string;
  /** 2–4 short follow-up prompts when the request is too generic. */
  clarifyingQuestions?: string[];
  /** Present when this response is a “find similar” search. */
  similarTo?: {
    id?: string;
    name: string;
  };
  /** True when this payload is a continuation batch to append (not replace). */
  expanded?: boolean;
  /**
   * Whether another expand is worth trying. False when the provider is
   * exhausted (e.g. sample catalog fully shown) or returned nothing new.
   */
  moreAvailable?: boolean;
  /**
   * Normalized title → up/down for cards that match remembered thumbs
   * (saved person + optional same-session votes).
   */
  feedbackByTitle?: Record<string, "up" | "down">;
  /**
   * Why AI results are unavailable (missing key, empty response, timeout, etc.).
   * Only set when status is "unavailable".
   */
  unavailableReason?:
    | "missing_key"
    | "ai_error"
    | "ai_empty"
    | "ai_timeout";
  /**
   * Safe provider rejection detail for diagnosis (e.g. "HTTP 400 · invalid_request_error").
   * Never includes API keys or raw request bodies.
   */
  unavailableDetail?: string;
};

/** Compact thumbs memory passed into prompts + ranking. */
export type TasteMemorySignal = {
  vote: "up" | "down";
  title: string;
  brand: string;
  category: string;
  primaryAngle: string;
  whySnippet: string;
  sourceGiftId?: string | null;
  titleKey?: string;
};

export type GiftSearchOptions = {
  /** Skip clarification and return the best available ideas. */
  forceResults?: boolean;
  /** When set, search for gifts similar to this item (never the same item). */
  similarTo?: SimilarGiftSeed;
  /**
   * Continue past an existing idea pool: invent another bounded batch,
   * never ask clarifying questions, and avoid already-shown titles.
   */
  expand?: boolean;
  /** Titles (and optional ids/urls) already shown — skip near-duplicates. */
  excludeIdeas?: Array<{ id?: string; name: string; url?: string | null }>;
  /** Titles the shopper disliked — steer away when present. */
  dislikedTitles?: string[];
  /** Titles the shopper liked — gently prefer more like these when present. */
  likedTitles?: string[];
  /**
   * Accumulated result-list steers (“more sports”, “more coffee”).
   * Applied on top of the base query / person profile — never replace it.
   */
  modifiers?: string[];
  /**
   * Likes / dislikes for this person (persisted + same-session).
   * Steers Grok prompts and light ranking; Find similar respects strong dislikes.
   */
  tasteMemory?: TasteMemorySignal[];
  /**
   * Opt-in only: allow the finite starter catalog when AI is missing/fails.
   * Default false so different people never get the same recycled list as the
   * primary “successful” search.
   */
  allowSampleFallback?: boolean;
  /**
   * Optional mid-pipeline callback: emit usable ideas before Buy verify
   * finishes so the UI can show a partial page while PDPs attach.
   */
  onPartial?: (result: GiftSearchResult) => void;
};

export type GiftSearchProvider = {
  search: (query: string, options?: GiftSearchOptions) => Promise<GiftSearchResult>;
};
