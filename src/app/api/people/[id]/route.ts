import { jsonPrivate, requireAccount } from "@/lib/auth";
import { sql } from "@/lib/db";
import { listFeedbackForPerson } from "@/lib/feedback";
import {
  getPersonForOwner,
  listGiftsForPerson,
  mapPerson,
  ownerKey,
  trimField,
  type PersonRow,
} from "@/lib/people";

type RouteContext = { params: Promise<{ id: string }> };

function fieldOrExisting(
  body: Record<string, unknown>,
  key: string,
  existing: string,
  max: number,
): string {
  if (body[key] === undefined) return existing;
  return trimField(body[key], max);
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
    const [gifts, feedback] = await Promise.all([
      listGiftsForPerson(identity, id),
      listFeedbackForPerson(identity, id),
    ]);
    return jsonPrivate({
      person: mapPerson(person, gifts.length),
      gifts,
      feedback,
    });
  } catch {
    return jsonPrivate(
      { error: "Couldn’t load that person." },
      { status: 500 },
    );
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  const identity = await requireAccount(request);
  if (identity instanceof Response) return identity;

  const { id } = await context.params;
  try {
    const existing = await getPersonForOwner(identity, id);
    if (!existing) {
      return jsonPrivate({ error: "Person not found." }, { status: 404 });
    }

    const body = (await request.json()) as Record<string, unknown>;
    const name =
      body.name !== undefined ? trimField(body.name, 80) : existing.name;
    if (!name) {
      return jsonPrivate({ error: "Name is required." }, { status: 400 });
    }

    const relationship = fieldOrExisting(
      body,
      "relationship",
      existing.relationship,
      80,
    );
    const notes = fieldOrExisting(body, "notes", existing.notes, 2000);
    const occasions = fieldOrExisting(
      body,
      "occasions",
      existing.occasions,
      400,
    );
    const interests = fieldOrExisting(
      body,
      "interests",
      existing.interests,
      800,
    );
    const birthday = fieldOrExisting(
      body,
      "birthday",
      textCol(existing.birthday),
      120,
    );
    const budgetRange = fieldOrExisting(
      body,
      "budgetRange",
      textCol(existing.budget_range),
      80,
    );
    const dislikes = fieldOrExisting(
      body,
      "dislikes",
      textCol(existing.dislikes),
      800,
    );
    const sizes = fieldOrExisting(body, "sizes", textCol(existing.sizes), 400);
    const hobbies = fieldOrExisting(
      body,
      "hobbies",
      textCol(existing.hobbies),
      800,
    );

    const { ownerSub, stage } = ownerKey(identity);
    const rows = await sql<PersonRow>(
      `update people
          set name = $1,
              relationship = $2,
              notes = $3,
              occasions = $4,
              interests = $5,
              birthday = $6,
              budget_range = $7,
              dislikes = $8,
              sizes = $9,
              hobbies = $10,
              updated_at = now()
        where id = $11 and owner_sub = $12 and stage = $13
        returning *`,
      [
        name,
        relationship,
        notes,
        occasions,
        interests,
        birthday,
        budgetRange,
        dislikes,
        sizes,
        hobbies,
        id,
        ownerSub,
        stage,
      ],
    );

    const gifts = await listGiftsForPerson(identity, id);
    return jsonPrivate({ person: mapPerson(rows[0], gifts.length) });
  } catch {
    return jsonPrivate(
      { error: "Couldn’t update that person." },
      { status: 500 },
    );
  }
}

function textCol(value: string | null | undefined): string {
  return typeof value === "string" ? value : "";
}

export async function DELETE(request: Request, context: RouteContext) {
  const identity = await requireAccount(request);
  if (identity instanceof Response) return identity;

  const { id } = await context.params;
  try {
    const existing = await getPersonForOwner(identity, id);
    if (!existing) {
      return jsonPrivate({ error: "Person not found." }, { status: 404 });
    }

    const { ownerSub, stage } = ownerKey(identity);
    await sql(
      `delete from people where id = $1 and owner_sub = $2 and stage = $3`,
      [id, ownerSub, stage],
    );
    return jsonPrivate({ ok: true });
  } catch {
    return jsonPrivate(
      { error: "Couldn’t delete that person." },
      { status: 500 },
    );
  }
}
