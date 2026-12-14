/**
 * Create/update person with rich gift-profile fields; check Find-gifts query.
 */
import { POST as createPerson } from "../src/app/api/people/route";
import { GET as getPerson, PATCH as patchPerson } from "../src/app/api/people/[id]/route";
import { POST as register } from "../src/app/api/auth/register/route";
import { buildGiftQueryFromPerson } from "../src/lib/person-search-query";
import type { PersonProfile } from "../src/lib/profile-types";

const stamp = Date.now();

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function cookieFrom(response: Response): string {
  const set = response.headers.get("set-cookie") ?? "";
  const match = /gg_session=([^;]+)/.exec(set);
  if (!match?.[1]) throw new Error(`missing session cookie: ${set}`);
  return `gg_session=${match[1]}`;
}

async function main() {
  const reg = await register(
    new Request("http://127.0.0.1:3000/api/auth/register", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "Pat",
        email: `pat-profile-${stamp}@example.com`,
        password: "pat-pass-99",
      }),
    }),
  );
  assert(reg.status === 201, `register ${reg.status}`);
  const cookie = cookieFrom(reg);

  const create = await createPerson(
    new Request("http://127.0.0.1:3000/api/people", {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify({
        name: "Ben",
        relationship: "uncle",
        birthday: "June 2",
        budgetRange: "under $100",
        interests: "gardening, jazz",
        hobbies: "woodworking",
        dislikes: "scented candles",
        sizes: "XL shirts",
        occasions: "Father's Day",
        notes: "loves practical tools",
      }),
    }),
  );
  const created = (await create.json()) as { person?: PersonProfile; error?: string };
  assert(create.status === 201 && created.person, `create ${create.status} ${created.error}`);
  const person = created.person!;
  assert(person.birthday === "June 2", "birthday");
  assert(person.budgetRange === "under $100", "budget");
  assert(person.dislikes === "scented candles", "dislikes");
  assert(person.sizes === "XL shirts", "sizes");
  assert(person.hobbies === "woodworking", "hobbies");

  const q = buildGiftQueryFromPerson(person);
  assert(q.includes("my uncle Ben"), q);
  assert(q.includes("birthday (June 2)"), q);
  assert(q.includes("under $100"), q);
  assert(q.includes("avoid scented candles"), q);

  const patched = await patchPerson(
    new Request(`http://127.0.0.1:3000/api/people/${person.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify({ budgetRange: "under $50", birthday: "June 3" }),
    }),
    { params: Promise.resolve({ id: person.id }) },
  );
  const patchData = (await patched.json()) as { person?: PersonProfile };
  assert(patched.status === 200, `patch ${patched.status}`);
  assert(patchData.person?.budgetRange === "under $50", "patch budget");
  assert(patchData.person?.birthday === "June 3", "patch birthday");
  assert(patchData.person?.hobbies === "woodworking", "patch keeps hobbies");

  const got = await getPerson(
    new Request(`http://127.0.0.1:3000/api/people/${person.id}`, {
      headers: { cookie },
    }),
    { params: Promise.resolve({ id: person.id }) },
  );
  const gotData = (await got.json()) as { person?: PersonProfile };
  assert(got.status === 200, "get");
  assert(gotData.person?.sizes === "XL shirts", "get sizes");

  console.log("verify-person-profile-api: ok", { id: person.id, query: q });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
