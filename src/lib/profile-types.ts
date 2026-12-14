export type ViewerSummary = {
  name: string;
  email: string;
};

export type PersonProfile = {
  id: string;
  name: string;
  relationship: string;
  notes: string;
  occasions: string;
  interests: string;
  birthday: string;
  budgetRange: string;
  dislikes: string;
  sizes: string;
  hobbies: string;
  createdAt: string;
  updatedAt: string;
  giftCount?: number;
};

export type SavedGift = {
  id: string;
  personId: string;
  title: string;
  imageUrl: string | null;
  buyUrl: string | null;
  priceApprox: number | null;
  notes: string;
  storeName: string | null;
  sourceGiftId: string | null;
  createdAt: string;
};

/** Remembered thumbs on gift ideas for this person. */
export type IdeaFeedbackSummary = {
  id: string;
  personId: string;
  title: string;
  brand: string;
  category: string;
  primaryAngle: string;
  vote: "up" | "down";
  updatedAt: string;
};

export type PersonFormValues = {
  name: string;
  relationship: string;
  notes: string;
  occasions: string;
  interests: string;
  birthday: string;
  budgetRange: string;
  dislikes: string;
  sizes: string;
  hobbies: string;
};

export const emptyPersonForm = (): PersonFormValues => ({
  name: "",
  relationship: "",
  notes: "",
  occasions: "",
  interests: "",
  birthday: "",
  budgetRange: "",
  dislikes: "",
  sizes: "",
  hobbies: "",
});

/** Common budget phrases that parse cleanly into gift search (under / up to). */
export const BUDGET_RANGE_OPTIONS = [
  { value: "", label: "Not sure yet" },
  { value: "under $25", label: "Under $25" },
  { value: "under $50", label: "Under $50" },
  { value: "under $75", label: "Under $75" },
  { value: "under $100", label: "Under $100" },
  { value: "under $150", label: "Under $150" },
  { value: "under $250", label: "Under $250" },
  { value: "under $500", label: "Under $500" },
  { value: "up to $150", label: "About $50–$150" },
  { value: "up to $300", label: "About $100–$300" },
  { value: "flexible budget", label: "Flexible" },
] as const;

export function personFormFromProfile(person: PersonProfile): PersonFormValues {
  return {
    name: person.name,
    relationship: person.relationship,
    notes: person.notes,
    occasions: person.occasions,
    interests: person.interests,
    birthday: person.birthday,
    budgetRange: person.budgetRange,
    dislikes: person.dislikes,
    sizes: person.sizes,
    hobbies: person.hobbies,
  };
}

/** True when any optional “more details” field has content. */
export function hasExtraPersonDetails(values: PersonFormValues): boolean {
  return Boolean(
    values.occasions.trim() ||
      values.hobbies.trim() ||
      values.dislikes.trim() ||
      values.sizes.trim() ||
      values.notes.trim(),
  );
}
