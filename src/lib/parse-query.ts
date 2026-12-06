import type { ParsedGiftQuery } from "./types";

const OCCASIONS: Array<{ key: string; patterns: RegExp[] }> = [
  { key: "christmas", patterns: [/\bchristmas\b/i, /\bxmas\b/i, /\bholiday\b/i] },
  { key: "birthday", patterns: [/\bbirthday\b/i, /\bbday\b/i] },
  { key: "anniversary", patterns: [/\banniversary\b/i] },
  { key: "valentine", patterns: [/\bvalentine'?s?\b/i] },
  { key: "wedding", patterns: [/\bwedding\b/i] },
  { key: "housewarming", patterns: [/\bhousewarming\b/i, /\bnew home\b/i] },
  { key: "graduation", patterns: [/\bgraduation\b/i, /\bgraduat/i] },
  { key: "mothers day", patterns: [/\bmother'?s day\b/i] },
  { key: "fathers day", patterns: [/\bfather'?s day\b/i] },
];

const RECIPIENTS: Array<{ key: string; patterns: RegExp[] }> = [
  { key: "wife", patterns: [/\bwife\b/i, /\bspouse\b/i] },
  { key: "husband", patterns: [/\bhusband\b/i] },
  { key: "partner", patterns: [/\bpartner\b/i, /\bsignificant other\b/i] },
  { key: "girlfriend", patterns: [/\bgirlfriend\b/i, /\bgf\b/i] },
  { key: "boyfriend", patterns: [/\bboyfriend\b/i, /\bbf\b/i] },
  { key: "mom", patterns: [/\bmom\b/i, /\bmother\b/i, /\bmum\b/i] },
  { key: "dad", patterns: [/\bdad\b/i, /\bfather\b/i] },
  { key: "sister", patterns: [/\bsister\b/i] },
  { key: "brother", patterns: [/\bbrother\b/i] },
  { key: "friend", patterns: [/\bfriend\b/i, /\bbestie\b/i] },
  { key: "teen", patterns: [/\bteen(?:ager)?\b/i] },
  { key: "child", patterns: [/\bchild\b/i, /\bkid\b/i, /\bson\b/i, /\bdaughter\b/i] },
  { key: "coworker", patterns: [/\bcoworker\b/i, /\bcolleague\b/i, /\bboss\b/i] },
];

const LIKE_HINTS = [
  "cashmere",
  "china",
  "porcelain",
  "european",
  "fashion",
  "italy",
  "italian",
  "france",
  "french",
  "silk",
  "leather",
  "perfume",
  "fragrance",
  "spa",
  "watch",
  "jewelry",
  "pearl",
  "wine",
  "cooking",
  "food",
  "travel",
  "art",
  "tech",
  "headphones",
  "golf",
  "sports",
  "sneakers",
  "shoes",
  "books",
  "coffee",
  "tea",
  "gardening",
  "outdoors",
  "music",
  "gaming",
  "fitness",
  "yoga",
  "skiing",
  "photography",
  "beauty",
  "skincare",
  "home",
  "decor",
  "luxury",
  "minimal",
  "cozy",
  "winter",
];

function extractBudget(text: string): number | undefined {
  const patterns = [
    /(?:less than|under|below|max(?:imum)?|up to|budget(?: of)?|no more than)\s*\$?\s*([\d,]+(?:\.\d+)?)/i,
    /\$\s*([\d,]+(?:\.\d+)?)\s*(?:or less|max|maximum|budget)?/i,
    /([\d,]+(?:\.\d+)?)\s*(?:dollars|usd)\b/i,
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match?.[1]) {
      const value = Number(match[1].replace(/,/g, ""));
      if (!Number.isNaN(value) && value > 0) return Math.round(value);
    }
  }
  return undefined;
}

function extractAvoidances(text: string): string[] {
  const match = text.match(
    /(?:avoid|not into|doesn'?t like|hate[sd]?|allergic to|no more)\s+(.+?)(?:\.|$)/i,
  );
  if (!match?.[1]) return [];
  return match[1]
    .split(/,| and |&|\//)
    .map((part) => part.trim().toLowerCase().replace(/[^a-z0-9\s-]/g, "").trim())
    .filter((part) => part.length > 2 && part.length < 40)
    .slice(0, 4);
}

function extractLikes(text: string): string[] {
  const lower = text.toLowerCase();
  const found = new Set<string>();

  for (const hint of LIKE_HINTS) {
    if (lower.includes(hint)) found.add(hint);
  }

  const likesClause = text.match(
    /(?:likes?|loves?|into|enjoys?|interested in|fan of)\s+(.+?)(?=\s*[.!]|\s+[—–-]\s*|\s+(?:avoid|but avoid|not into|doesn'?t like|under|budget)\b|$)/i,
  );
  if (likesClause?.[1]) {
    const stopWords = new Set([
      "budget",
      "under",
      "around",
      "about",
      "less",
      "than",
      "mothers",
      "fathers",
      "day",
      "birthday",
      "christmas",
      "anniversary",
      "prefers",
      "prefer",
      "practical",
      "keepsakes",
      "special",
      "memorable",
      "avoid",
    ]);
    likesClause[1]
      .split(/,| and |&|\//)
      .map((part) => part.trim().toLowerCase())
      .filter((part) => part.length > 2 && part.length < 40)
      .forEach((part) => {
        const cleaned = part.replace(/[^a-z0-9\s-]/g, "").trim();
        if (!cleaned) return;
        // Drop fragments that are mostly budget/occasion filler.
        const tokens = cleaned.split(/\s+/);
        if (tokens.every((t) => stopWords.has(t) || /^\d+$/.test(t))) return;
        if (/^\d+$/.test(cleaned) || /budget|\$\d|avoid/.test(cleaned)) return;
        found.add(cleaned);
      });
  }

  // Drop compound likes already covered by shorter parts (e.g. "european fashion"
  // when both "european" and "fashion" are present).
  const list = [...found];
  return list.filter((like) => {
    const parts = like.split(/\s+/).filter(Boolean);
    if (parts.length < 2) return true;
    return !parts.every((part) =>
      list.some((other) => other !== like && (other === part || other.includes(part))),
    );
  });
}

export function parseGiftQuery(raw: string): ParsedGiftQuery {
  const text = raw.trim();
  let occasion: string | undefined;
  let recipient: string | undefined;

  for (const entry of OCCASIONS) {
    if (entry.patterns.some((p) => p.test(text))) {
      occasion = entry.key;
      break;
    }
  }

  for (const entry of RECIPIENTS) {
    if (entry.patterns.some((p) => p.test(text))) {
      recipient = entry.key;
      break;
    }
  }

  return {
    raw: text,
    occasion,
    recipient,
    budgetMax: extractBudget(text),
    likes: extractLikes(text),
    avoidances: extractAvoidances(text),
  };
}
