/**
 * Result steers merge onto the base brief / person profile — never replace it.
 */
import {
  appendModifier,
  formatModifiersForPrompt,
  mergeSearchQuery,
  sanitizeModifiers,
} from "../src/lib/search-modifiers";
import { buildGiftQueryFromPerson } from "../src/lib/person-search-query";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

const base = buildGiftQueryFromPerson({
  name: "Alex",
  relationship: "brother",
  birthday: "",
  budgetRange: "under $100",
  interests: "cooking",
  hobbies: "",
  dislikes: "novelty socks",
  sizes: "",
  occasions: "birthday",
  notes: "",
});

assert(base.includes("brother Alex"), "base who");
assert(base.includes("cooking"), "base likes");

const empty = sanitizeModifiers(["  ", "", null, 12] as unknown[]);
assert(empty.length === 0, "empty sanitize");

const cleaned = sanitizeModifiers([
  " more sports ",
  "more sports",
  "more coffee things",
  "x".repeat(200),
]);
assert(cleaned.length === 3, `dedupe+trim got ${cleaned.length}`);
assert(cleaned[0] === "more sports", "trim first");
assert(cleaned[1] === "more coffee things", "second");
assert(cleaned[2]!.length === 120, "cap length");

const stacked = appendModifier(["more sports"], "more coffee things");
assert(stacked.join("|") === "more sports|more coffee things", "append");

const merged = mergeSearchQuery(base, stacked);
assert(merged.startsWith(base), "base preserved at front");
assert(/Steer toward/.test(merged), "steer suffix");
assert(merged.includes("more sports"), "sports in merge");
assert(merged.includes("more coffee things"), "coffee in merge");
assert(!merged.startsWith("more sports"), "steer does not replace base");

const prompt = formatModifiersForPrompt(stacked);
assert(/Shopper steers/.test(prompt), "prompt header");
assert(/must not replace/.test(prompt), "keep brief rule");
assert(prompt.includes("more sports"), "prompt sports");

const noSteer = mergeSearchQuery(base, []);
assert(noSteer === base, "no modifiers leaves base alone");

console.log("verify-search-modifiers: ok");
