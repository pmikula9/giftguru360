import type { PersonProfile } from "./profile-types";

/** Fields needed to compose a gift search from a saved profile. */
export type PersonSearchFields = Pick<
  PersonProfile,
  | "name"
  | "relationship"
  | "notes"
  | "occasions"
  | "interests"
  | "birthday"
  | "budgetRange"
  | "dislikes"
  | "sizes"
  | "hobbies"
>;

/**
 * Build a natural-language gift request from a saved person profile.
 * Feeds the same parse / specificity / personalize path as typed search.
 * Thin profiles stay intentionally sparse so the gift API can ask clarifying prompts.
 */
function t(value: string | null | undefined): string {
  return typeof value === "string" ? value.trim() : "";
}

export function buildGiftQueryFromPerson(person: PersonSearchFields): string {
  const name = t(person.name);
  const relationship = t(person.relationship);
  const birthday = t(person.birthday);
  const occasions = t(person.occasions);
  const interests = t(person.interests);
  const hobbies = t(person.hobbies);
  const budgetRange = t(person.budgetRange);
  const dislikes = t(person.dislikes);
  const sizes = t(person.sizes);
  const notes = t(person.notes);

  const who = relationship
    ? `my ${relationship}${name ? ` ${name}` : ""}`
    : name || "someone";

  const occasionBits: string[] = [];
  if (birthday) {
    occasionBits.push(`birthday (${birthday})`);
  }
  if (occasions) {
    occasionBits.push(occasions);
  }

  const chunks: string[] = [
    occasionBits.length > 0
      ? `a gift for ${who} for ${occasionBits.join(" and ")}`
      : `a gift for ${who}`,
  ];

  if (budgetRange && !/^flexible/i.test(budgetRange)) {
    chunks.push(budgetRange);
  }

  const likesBits = [interests, hobbies].filter(Boolean);
  if (likesBits.length > 0) {
    chunks.push(`who likes ${likesBits.join("; hobbies: ")}`);
  }

  if (dislikes) {
    chunks.push(`avoid ${dislikes}`);
  }

  if (sizes) {
    chunks.push(`sizes: ${sizes}`);
  }

  if (notes) {
    chunks.push(notes);
  }

  return chunks.join(", ").replace(/\s+/g, " ").trim().slice(0, 800);
}

/** Home search URL that runs immediately for this person. */
export function personSearchHref(
  person: PersonSearchFields & { id: string },
): string {
  const params = new URLSearchParams();
  params.set("q", buildGiftQueryFromPerson(person));
  params.set("person", person.id);
  return `/?${params.toString()}`;
}
