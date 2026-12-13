import { jsonPrivate, newId, requireAccount } from "@/lib/auth";
import { sql } from "@/lib/db";
import {
  listPeople,
  mapPerson,
  ownerKey,
  trimField,
  type PersonRow,
} from "@/lib/people";

export async function GET(request: Request) {
  const identity = await requireAccount(request);
  if (identity instanceof Response) return identity;

  try {
    const people = await listPeople(identity);
    return jsonPrivate({ people });
  } catch {
    return jsonPrivate(
      { error: "Couldn’t load people right now." },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  const identity = await requireAccount(request);
  if (identity instanceof Response) return identity;

  try {
    const body = (await request.json()) as Record<string, unknown>;
    const name = trimField(body.name, 80);
    if (!name) {
      return jsonPrivate({ error: "Name is required." }, { status: 400 });
    }

    const relationship = trimField(body.relationship, 80);
    const notes = trimField(body.notes, 2000);
    const occasions = trimField(body.occasions, 400);
    const interests = trimField(body.interests, 800);
    const { ownerSub, stage } = ownerKey(identity);
    const id = newId();

    const rows = await sql<PersonRow>(
      `insert into people
         (id, owner_sub, stage, name, relationship, notes, occasions, interests)
       values ($1, $2, $3, $4, $5, $6, $7, $8)
       returning *`,
      [id, ownerSub, stage, name, relationship, notes, occasions, interests],
    );

    return jsonPrivate({ person: mapPerson(rows[0], 0) }, { status: 201 });
  } catch {
    return jsonPrivate(
      { error: "Couldn’t save that person." },
      { status: 500 },
    );
  }
}
