export type GiftIdea = {
  id: string;
  name: string;
  whyItFits: string;
  priceApprox: number;
  category: string;
  tags: string[];
  occasions: string[];
  recipients: string[];
  /** Real retailer product or search page where the gift can be bought. */
  url: string;
  /** Display name for the store (e.g. Nordstrom, Amazon). */
  storeName: string;
  /** HTTPS product photo URL when available. */
  imageUrl?: string;
};

export type ParsedGiftQuery = {
  raw: string;
  occasion?: string;
  recipient?: string;
  budgetMax?: number;
  likes: string[];
};

export type GiftResultIdea = {
  id: string;
  name: string;
  whyItFits: string;
  priceApprox: number;
  category: string;
  matchScore: number;
  url: string;
  storeName: string;
  /** Sanitized HTTPS product photo, or null when missing/invalid. */
  imageUrl: string | null;
};

export type GiftSearchStatus = "results" | "needs_clarification";

export type GiftSearchResult = {
  /** Whether we returned gift ideas or need more detail first. */
  status: GiftSearchStatus;
  ideas: GiftResultIdea[];
  parsed: ParsedGiftQuery;
  provider: "sample" | "ai";
  note?: string;
  /** 2–4 short follow-up prompts when the request is too generic. */
  clarifyingQuestions?: string[];
};

export type GiftSearchOptions = {
  /** Skip clarification and return the best available ideas. */
  forceResults?: boolean;
};

export type GiftSearchProvider = {
  search: (query: string, options?: GiftSearchOptions) => Promise<GiftSearchResult>;
};
