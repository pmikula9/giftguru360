import { jsonPrivate, newId, requireAccount } from "@/lib/auth";
import { sql } from "@/lib/db";
import {
  getPersonForOwner,
  listGiftsForPerson,
  mapGift,
  ownerKey,
  trimField,
  type SavedGiftRow,
} from "@/lib/people";

type RouteContext = { params: Promise<{ id: string }> };

function sanitizeUrl(value: unknown, max = 2000): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().slice(0, max);
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export async function GET(request: Request, context: RouteContext) {
  const identity = await requireAccount(request);
  if (identity instanceof Response) return identity;

  const { id } = await context.params;
  try {
    const person = await getPersonForOwner(identity, id);
    if (!person) {
      return jsonPrivate({ error: "Person not found." }, { status: 404 });
    }
    const gifts = await listGiftsForPerson(identity, id);
    return jsonPrivate({ gifts });
  } catch {
    return jsonPrivate(
      { error: "Couldn’t load saved gifts." },
      { status: 500 },
    );
  }
}

export async function POST(request: Request, context: RouteContext) {
  const identity = await requireAccount(request);
  if (identity instanceof Response) return identity;

  const { id: personId } = await context.params;
  try {
    const person = await getPersonForOwner(identity, personId);
    if (!person) {
      return jsonPrivate({ error: "Person not found." }, { status: 404 });
    }

    const body = (await request.json()) as Record<string, unknown>;
    const title = trimField(body.title, 200);
    if (!title) {
      return jsonPrivate({ error: "Gift title is required." }, { status: 400 });
    }

    const notes = trimField(body.notes, 2000);
    const storeName = trimField(body.storeName, 80) || null;
    const sourceGiftId = trimField(body.sourceGiftId, 120) || null;
    const imageUrl = sanitizeUrl(body.imageUrl);
    const buyUrl = sanitizeUrl(body.buyUrl);
    let priceApprox: number | null = null;
    if (typeof body.priceApprox === "number" && Number.isFinite(body.priceApprox)) {
      priceApprox = Math.max(0, Math.min(body.priceApprox, 1_000_000));
    }

    const { ownerSub, stage } = ownerKey(identity);
    const id = newId();
    const rows = await sql<SavedGiftRow>(
      `insert into saved_gifts
         (id, owner_sub, stage, person_id, title, image_url, buy_url,
          price_approx, notes, store_name, source_gift_id)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       returning *`,
      [
        id,
        ownerSub,
        stage,
        personId,
        title,
        imageUrl,
        buyUrl,
        priceApprox,
        notes,
        storeName,
        sourceGiftId,
      ],
    );

    return jsonPrivate({ gift: mapGift(rows[0]) }, { status: 201 });
  } catch {
    return jsonPrivate(
      { error: "Couldn’t save that gift idea." },
      { status: 500 },
    );
  }
}
