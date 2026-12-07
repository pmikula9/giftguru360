import type { ParsedGiftQuery } from "./types";

const PORCELAIN_CHINA_HINT =
  /\b(porcelain|tableware|dinnerware|bone\s*china|fine\s*china|tea\s*set|plates?|dishes|crockery|wedgwood|limoges)\b/i;
const TRAVEL_CHINA_HINT =
  /\b(travel|culture|chinese|beijing|shanghai|asia|hong\s*kong|trip\s+to\s+china|visit(?:ing)?\s+china|china\s+travel)\b/i;

/**
 * “China” can mean porcelain/tableware or travel/culture. Ask a quick
 * clarify when both readings are still plausible.
 */
export function needsChinaClarify(parsed: ParsedGiftQuery): boolean {
  const raw = parsed.raw || "";
  const likes = parsed.likes.map((like) => like.toLowerCase());
  const mentionsChina =
    likes.some((like) => like === "china" || /(^|\s)china(\s|$)/.test(like)) ||
    /\bchina\b/i.test(raw);

  if (!mentionsChina) return false;

  // Multi-word likes / phrases already pick a sense.
  if (likes.some((like) => /bone\s*china|fine\s*china|porcelain|tableware|dinnerware/.test(like))) {
    return false;
  }
  if (likes.some((like) => /travel|culture|chinese/.test(like))) {
    return false;
  }

  if (PORCELAIN_CHINA_HINT.test(raw) || TRAVEL_CHINA_HINT.test(raw)) {
    return false;
  }

  return true;
}

/** Short follow-ups for ambiguous taste words (e.g. china). */
export function ambiguousTasteQuestions(parsed: ParsedGiftQuery): string[] {
  const questions: string[] = [];
  if (needsChinaClarify(parsed)) {
    questions.push(
      'When you say “china,” do you mean porcelain / tableware, or travel / culture related to China?',
    );
  }
  return questions;
}

/**
 * Decide whether a gift request is specific enough to personalize,
 * or still too vague (e.g. "gift for my mom").
 *
 * Interests/likes are the strongest signal. Budget + occasion + recipient
 * together is also enough to return ideas. Thin requests should ask
 * thoughtful follow-ups first.
 */
export function isQuerySpecificEnough(parsed: ParsedGiftQuery): boolean {
  const hasLikes = parsed.likes.length > 0;
  if (hasLikes) return true;

  const hasBudget = parsed.budgetMax != null;
  const hasOccasion = Boolean(parsed.occasion);
  const hasRecipient = Boolean(parsed.recipient);

  // Recipient + occasion + budget without tastes is still workable.
  if (hasRecipient && hasOccasion && hasBudget) return true;

  // Longer free-text that already carries personality cues beyond labels.
  const words = parsed.raw
    .toLowerCase()
    .split(/[^a-z0-9$]+/)
    .filter(Boolean);
  const filler = new Set([
    "a",
    "an",
    "the",
    "for",
    "my",
    "gift",
    "gifts",
    "present",
    "presents",
    "idea",
    "ideas",
    "please",
    "looking",
    "need",
    "want",
    "something",
    "someone",
    "who",
    "is",
    "to",
    "of",
    "and",
    "or",
    "under",
    "less",
    "than",
    "about",
  ]);
  const contentWords = words.filter((w) => !filler.has(w) && w.length > 1);
  if (contentWords.length >= 6 && (hasRecipient || hasOccasion || hasBudget)) {
    return true;
  }

  return false;
}

/** Build 2–4 short clarifying prompts based on what’s missing. */
export function buildClarifyingQuestions(parsed: ParsedGiftQuery): string[] {
  const questions: string[] = [...ambiguousTasteQuestions(parsed)];
  const who = parsed.recipient ? `your ${parsed.recipient}` : "them";

  if (parsed.likes.length === 0) {
    questions.push(
      `What does ${who} love or spend free time on — hobbies, styles, brands, materials, or little rituals?`,
    );
  }

  if (parsed.budgetMax == null) {
    questions.push("What’s a comfortable budget range for this gift?");
  }

  if (!parsed.occasion) {
    questions.push("What’s the occasion, and when do you need the gift?");
  }

  if (!parsed.recipient) {
    questions.push("Who is this for, and roughly how old are they?");
  }

  // Style / practicality always helps personalization when still thin.
  if (questions.length < 3) {
    questions.push(
      `Do they prefer practical everyday gifts, or something more special and memorable?`,
    );
  }

  if (
    questions.length < 3 ||
    (questions.length < 4 && !(parsed.avoidances && parsed.avoidances.length))
  ) {
    questions.push(
      `Anything they already have plenty of — or that you’d rather avoid?`,
    );
  }

  // Keep 2–4 thoughtful prompts.
  return questions.slice(0, 4);
}

export function clarificationNote(parsed: ParsedGiftQuery): string {
  const who = parsed.recipient ? `your ${parsed.recipient}` : "them";
  return `A little more about ${who} will help us suggest gifts that feel personal — not generic.`;
}
