import { sql } from "./db";

export type PersonRow = {
  id: string;
  owner_sub: string;
  stage: string;
  name: string;
  relationship: string;
  notes: string;
  occasions: string;
  interests: string;
  birthday: string;
  budget_range: string;
  dislikes: string;
  sizes: string;
  hobbies: string;
  created_at: string | Date;
  updated_at: string | Date;
};

export type SavedGiftRow = {
  id: string;
  owner_sub: string;
  stage: string;
  person_id: string;
  title: string;
  image_url: string | null;
  buy_url: string | null;
  price_approx: number | null;
  notes: string;
  store_name: string | null;
  source_gift_id: string | null;
  created_at: string | Date;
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

function toIso(value: string | Date): string {
  if (value instanceof Date) return value.toISOString();
  return new Date(value).toISOString();
}

function textCol(value: string | null | undefined): string {
  return typeof value === "string" ? value : "";
}

export function mapPerson(
  row: PersonRow,
  giftCount?: number,
): PersonProfile {
  return {
    id: row.id,
    name: row.name,
    relationship: row.relationship,
    notes: row.notes,
    occasions: row.occasions,
    interests: row.interests,
    birthday: textCol(row.birthday),
    budgetRange: textCol(row.budget_range),
    dislikes: textCol(row.dislikes),
    sizes: textCol(row.sizes),
    hobbies: textCol(row.hobbies),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
    ...(giftCount !== undefined ? { giftCount } : {}),
  };
}

export function mapGift(row: SavedGiftRow): SavedGift {
  return {
    id: row.id,
    personId: row.person_id,
    title: row.title,
    imageUrl: row.image_url,
    buyUrl: row.buy_url,
    priceApprox:
      row.price_approx === null || row.price_approx === undefined
        ? null
        : Number(row.price_approx),
    notes: row.notes,
    storeName: row.store_name,
    sourceGiftId: row.source_gift_id,
    createdAt: toIso(row.created_at),
  };
}

/** App account that owns saved people, gifts, and thumbs. */
export type AccountOwner = { id: string };

/** Keeps account rows apart from any older Cursor-scoped rows. */
export const ACCOUNT_STAGE = "account";

export function ownerKey(owner: AccountOwner): {
  ownerSub: string;
  stage: string;
} {
  return { ownerSub: owner.id, stage: ACCOUNT_STAGE };
}

export async function listPeople(owner: AccountOwner): Promise<PersonProfile[]> {
  const { ownerSub, stage } = ownerKey(owner);
  const rows = await sql<PersonRow & { gift_count: string | number }>(
    `select p.*,
            (select count(*)::int from saved_gifts g where g.person_id = p.id) as gift_count
       from people p
      where p.owner_sub = $1 and p.stage = $2
      order by lower(p.name) asc, p.created_at asc`,
    [ownerSub, stage],
  );
  return rows.map((row) => mapPerson(row, Number(row.gift_count) || 0));
}

export async function getPersonForOwner(
  owner: AccountOwner,
  personId: string,
): Promise<PersonRow | null> {
  const { ownerSub, stage } = ownerKey(owner);
  const rows = await sql<PersonRow>(
    `select * from people
      where id = $1 and owner_sub = $2 and stage = $3
      limit 1`,
    [personId, ownerSub, stage],
  );
  return rows[0] ?? null;
}

export async function listGiftsForPerson(
  owner: AccountOwner,
  personId: string,
): Promise<SavedGift[]> {
  const { ownerSub, stage } = ownerKey(owner);
  const rows = await sql<SavedGiftRow>(
    `select * from saved_gifts
      where person_id = $1 and owner_sub = $2 and stage = $3
      order by created_at desc`,
    [personId, ownerSub, stage],
  );
  return rows.map(mapGift);
}

export function trimField(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, max);
}
