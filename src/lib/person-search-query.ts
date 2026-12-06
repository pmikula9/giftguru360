import type { PersonProfile } from "./profile-types";

/** Fields needed to compose a gift search from a saved profile. */
export type PersonSearchFields = Pick<
  PersonProfile,
  "name" | "relationship" | "notes" | "occasions" | "interests"
>;

/**
 * Build a natural-language gift request from a saved person profile.
 * Feeds the same parse / specificity / personalize path as typed search.
 * Thin profiles stay intentionally sparse so the gift API can ask clarifying prompts.
 */
export function buildGiftQueryFromPerson(person: PersonSearchFields): string {
  const name = person.name.trim();
  const relationship = person.relationship.trim();
  const occasions = person.occasions.trim();
  const interests = person.interests.trim();
  const notes = person.notes.trim();

  const who = relationship
    ? `my ${relationship}${name ? ` ${name}` : ""}`
    : name || "someone";

  const chunks: string[] = [`a gift for ${who}`];

  if (occasions) {
    chunks[0] += ` for ${occasions}`;
  }

  if (interests) {
    chunks.push(`who likes ${interests}`);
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
