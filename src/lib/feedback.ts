import type { PersonIdentity } from "../../cursor/identity";
import { sql } from "./db";
import {
  extractBrandHint,
  feedbackTitleKey,
  signalFromIdea,
  type FeedbackIdeaInput,
  type FeedbackVote,
} from "./feedback-signals";
import { ownerKey } from "./people";
import type { TasteMemorySignal } from "./types";

export type { TasteMemorySignal, FeedbackVote, FeedbackIdeaInput };
export {
  applyStrongDislikeSoftFilter,
  applyTasteMemoryRanking,
  extractBrandHint,
  feedbackScoreBoost,
  feedbackTitleKey,
  formatTasteMemoryForPrompt,
  mergeTasteSignals,
  normalizeSessionSignals,
  signalFromIdea,
  votesByTitleKey,
} from "./feedback-signals";

export type IdeaFeedbackRow = {
  id: string;
  owner_sub: string;
  stage: string;
  person_id: string;
  title: string;
  title_key: string;
  brand: string;
  category: string;
  primary_angle: string;
  why_snippet: string;
  source_gift_id: string | null;
  vote: FeedbackVote;
  created_at: string | Date;
  updated_at: string | Date;
};

export type IdeaFeedback = {
  id: string;
  personId: string;
  title: string;
  titleKey: string;
  brand: string;
  category: string;
  primaryAngle: string;
  whySnippet: string;
  sourceGiftId: string | null;
  vote: FeedbackVote;
  createdAt: string;
  updatedAt: string;
};

function toIso(value: string | Date): string {
  if (value instanceof Date) return value.toISOString();
  return new Date(value).toISOString();
}

export function mapFeedback(row: IdeaFeedbackRow): IdeaFeedback {
  return {
    id: row.id,
    personId: row.person_id,
    title: row.title,
    titleKey: row.title_key,
    brand: row.brand,
    category: row.category,
    primaryAngle: row.primary_angle,
    whySnippet: row.why_snippet,
    sourceGiftId: row.source_gift_id,
    vote: row.vote,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

export function signalFromRow(row: IdeaFeedback | IdeaFeedbackRow): TasteMemorySignal {
  if ("personId" in row) {
    return {
      vote: row.vote,
      title: row.title,
      brand: row.brand,
      category: row.category,
      primaryAngle: row.primaryAngle,
      whySnippet: row.whySnippet,
      sourceGiftId: row.sourceGiftId,
      titleKey: row.titleKey,
    };
  }
  return {
    vote: row.vote,
    title: row.title,
    brand: row.brand,
    category: row.category,
    primaryAngle: row.primary_angle,
    whySnippet: row.why_snippet,
    sourceGiftId: row.source_gift_id,
    titleKey: row.title_key,
  };
}

export async function listFeedbackForPerson(
  identity: PersonIdentity,
  personId: string,
): Promise<IdeaFeedback[]> {
  const { ownerSub, stage } = ownerKey(identity);
  const rows = await sql<IdeaFeedbackRow>(
    `select * from idea_feedback
      where person_id = $1 and owner_sub = $2 and stage = $3
      order by updated_at desc
      limit 60`,
    [personId, ownerSub, stage],
  );
  return rows.map(mapFeedback);
}

export async function upsertIdeaFeedback(
  identity: PersonIdentity,
  personId: string,
  idea: FeedbackIdeaInput,
  vote: FeedbackVote,
): Promise<IdeaFeedback> {
  const { ownerSub, stage } = ownerKey(identity);
  const signal = signalFromIdea(idea, vote);
  const titleKey = signal.titleKey || feedbackTitleKey(signal.title);
  if (!titleKey) {
    throw new Error("title_required");
  }

  const id = crypto.randomUUID();
  const rows = await sql<IdeaFeedbackRow>(
    `insert into idea_feedback
       (id, owner_sub, stage, person_id, title, title_key, brand, category,
        primary_angle, why_snippet, source_gift_id, vote, created_at, updated_at)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12, now(), now())
     on conflict (owner_sub, stage, person_id, title_key)
     do update set
       title = excluded.title,
       brand = excluded.brand,
       category = excluded.category,
       primary_angle = excluded.primary_angle,
       why_snippet = excluded.why_snippet,
       source_gift_id = coalesce(excluded.source_gift_id, idea_feedback.source_gift_id),
       vote = excluded.vote,
       updated_at = now()
     returning *`,
    [
      id,
      ownerSub,
      stage,
      personId,
      signal.title,
      titleKey,
      signal.brand || extractBrandHint(signal.title),
      signal.category,
      signal.primaryAngle,
      signal.whySnippet,
      signal.sourceGiftId || null,
      vote,
    ],
  );
  return mapFeedback(rows[0]);
}

export async function clearIdeaFeedback(
  identity: PersonIdentity,
  personId: string,
  title: string,
): Promise<boolean> {
  const { ownerSub, stage } = ownerKey(identity);
  const titleKey = feedbackTitleKey(title);
  if (!titleKey) return false;
  const rows = await sql<{ id: string }>(
    `delete from idea_feedback
      where owner_sub = $1 and stage = $2 and person_id = $3 and title_key = $4
      returning id`,
    [ownerSub, stage, personId, titleKey],
  );
  return rows.length > 0;
}
