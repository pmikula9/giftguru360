import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
// Next can load this module more than once. Share one database across copies.
const cache = globalThis as unknown as {
  giftguruDbPool?: pg.Pool;
  giftguruDbLocal?: Promise<PGlite>;
};

export async function sql<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  if (databaseUrl !== "") {
    cache.giftguruDbPool ??= new pg.Pool({
      connectionString: databaseUrl,
      max: 5,
    });
    return (await cache.giftguruDbPool.query(text, params)).rows as T[];
  }
  cache.giftguruDbLocal ??= startLocal().catch((error: unknown) => {
    cache.giftguruDbLocal = undefined;
    throw error;
  });
  return (await (await cache.giftguruDbLocal).query<T>(text, params)).rows;
}

async function startLocal(): Promise<PGlite> {
  const db = new PGlite();
  const files = (await readdir("migrations").catch(() => []))
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files) {
    await db.exec(await readFile(`migrations/${file}`, "utf8"));
  }
  return db;
}
