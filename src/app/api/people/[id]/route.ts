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

    const relationship =
      body.relationship !== undefined
        ? trimField(body.relationship, 80)
        : existing.relationship;
    const notes =
      body.notes !== undefined ? trimField(body.notes, 2000) : existing.notes;
    const occasions =
      body.occasions !== undefined
        ? trimField(body.occasions, 400)
        : existing.occasions;
    const interests =
      body.interests !== undefined
        ? trimField(body.interests, 800)
        : existing.interests;

    const { ownerSub, stage } = ownerKey(identity);
    const rows = await sql<PersonRow>(
      `update people
          set name = $1,
              relationship = $2,
              notes = $3,
              occasions = $4,
              interests = $5,
              updated_at = now()
        where id = $6 and owner_sub = $7 and stage = $8
        returning *`,
      [
        name,
        relationship,
        notes,
        occasions,
        interests,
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
