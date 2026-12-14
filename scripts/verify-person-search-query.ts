/**
 * Saved-profile → gift query: birthday, budget, likes, avoid, sizes, hobbies.
 */
import { parseGiftQuery } from "../src/lib/parse-query";
import { buildGiftQueryFromPerson } from "../src/lib/person-search-query";
import type { PersonSearchFields } from "../src/lib/person-search-query";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

const rich: PersonSearchFields = {
  name: "Maya",
  relationship: "sister",
  birthday: "March 15",
  budgetRange: "under $75",
  interests: "cashmere and espresso",
  hobbies: "pottery",
  dislikes: "perfume, novelty mugs",
  sizes: "shirt M, shoe 8",
  occasions: "Christmas",
  notes: "prefers useful over decorative",
};

const query = buildGiftQueryFromPerson(rich);
console.log("query:", query);

assert(query.includes("sister Maya"), "who");
assert(query.includes("birthday (March 15)"), "birthday");
assert(query.includes("Christmas"), "occasions");
assert(query.includes("under $75"), "budget");
assert(query.includes("who likes cashmere"), "likes");
assert(query.includes("hobbies: pottery"), "hobbies");
assert(query.includes("avoid perfume"), "avoid");
assert(query.includes("sizes: shirt M"), "sizes");

const parsed = parseGiftQuery(query);
assert(parsed.budgetMax === 75, `budgetMax ${parsed.budgetMax}`);
const avoidances = parsed.avoidances ?? [];
assert(
  avoidances.some((a) => /perfume/.test(a)),
  `avoidances ${JSON.stringify(avoidances)}`,
);

const empty: PersonSearchFields = {
  name: "Sam",
  relationship: "",
  birthday: "",
  budgetRange: "",
  interests: "",
  hobbies: "",
  dislikes: "",
  sizes: "",
  occasions: "",
  notes: "",
};
const thin = buildGiftQueryFromPerson(empty);
assert(thin === "a gift for Sam", `thin: ${thin}`);

const flexible = buildGiftQueryFromPerson({
  ...empty,
  budgetRange: "flexible budget",
  interests: "gardening",
});
assert(!flexible.includes("flexible"), `flexible omitted: ${flexible}`);
assert(flexible.includes("who likes gardening"), "likes only");

console.log("verify-person-search-query: ok");
