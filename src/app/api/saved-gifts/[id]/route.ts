import { jsonPrivate, requireAccount } from "@/lib/auth";
import { sql } from "@/lib/db";
import { ownerKey, type SavedGiftRow } from "@/lib/people";

type RouteContext = { params: Promise<{ id: string }> };

export async function DELETE(request: Request, context: RouteContext) {
  const identity = await requireAccount(request);
  if (identity instanceof Response) return identity;

  const { id } = await context.params;
  try {
    const { ownerSub, stage } = ownerKey(identity);
    const rows = await sql<SavedGiftRow>(
      `delete from saved_gifts
        where id = $1 and owner_sub = $2 and stage = $3
        returning *`,
      [id, ownerSub, stage],
    );
    if (!rows[0]) {
      return jsonPrivate({ error: "Saved gift not found." }, { status: 404 });
    }
    return jsonPrivate({ ok: true });
  } catch {
    return jsonPrivate(
      { error: "Couldn’t remove that gift." },
      { status: 500 },
    );
  }
}
