export type ViewerSummary = {
  name: string;
  email: string;
  simulated: boolean;
};

export type PersonProfile = {
  id: string;
  name: string;
  relationship: string;
  notes: string;
  occasions: string;
  interests: string;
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
};

export const emptyPersonForm = (): PersonFormValues => ({
  name: "",
  relationship: "",
  notes: "",
  occasions: "",
  interests: "",
});
