export type GiftIdea = {
  id: string;
  name: string;
  whyItFits: string;
  priceApprox: number;
  category: string;
  tags: string[];
  occasions: string[];
  recipients: string[];
};

export type ParsedGiftQuery = {
  raw: string;
  occasion?: string;
  recipient?: string;
  budgetMax?: number;
  likes: string[];
};

export type GiftSearchResult = {
  ideas: Array<{
    id: string;
    name: string;
    whyItFits: string;
    priceApprox: number;
    category: string;
    matchScore: number;
  }>;
  parsed: ParsedGiftQuery;
  provider: "sample" | "ai";
  note?: string;
};

export type GiftSearchProvider = {
  search: (query: string) => Promise<GiftSearchResult>;
};
