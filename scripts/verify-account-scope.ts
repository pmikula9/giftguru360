/**
 * Account scope: two email accounts only see their own people, gifts, and thumbs.
 * Guests can hit gift search (it is not a sign-in wall) and cannot list people.
 */
import { DELETE as deletePerson } from "../src/app/api/people/[id]/route";
import { POST as saveGift } from "../src/app/api/people/[id]/gifts/route";
import { GET as listPeople, POST as createPerson } from "../src/app/api/people/route";
import { POST as feedback } from "../src/app/api/feedback/route";
import { POST as gifts } from "../src/app/api/gifts/route";
import { POST as login } from "../src/app/api/auth/login/route";
import { POST as logout } from "../src/app/api/auth/logout/route";
import { GET as me } from "../src/app/api/me/route";
import { POST as register } from "../src/app/api/auth/register/route";

const stamp = Date.now();

function cookieFrom(response: Response): string {
  const set = response.headers.get("set-cookie") ?? "";
  const match = /gg_session=([^;]+)/.exec(set);
  if (!match?.[1]) throw new Error(`missing session cookie: ${set}`);
  return `gg_session=${match[1]}`;
}

async function json(
  handler: (request: Request) => Promise<Response>,
  path: string,
  body: unknown,
  cookie?: string,
): Promise<{ status: number; data: Record<string, unknown>; response: Response }> {
  const response = await handler(
    new Request(`http://127.0.0.1:3000${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(cookie ? { cookie } : {}),
      },
      body: JSON.stringify(body),
    }),
  );
  const data = (await response.json()) as Record<string, unknown>;
  return { status: response.status, data, response };
}

async function getPeople(cookie?: string) {
  const response = await listPeople(
    new Request("http://127.0.0.1:3000/api/people", {
      headers: cookie ? { cookie } : {},
    }),
  );
  const data = (await response.json()) as {
    people?: Array<{ id: string; name: string }>;
    error?: string;
  };
  return { status: response.status, data };
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

async function main() {
  const aliceEmail = `alice-${stamp}@example.com`;
  const bobEmail = `bob-${stamp}@example.com`;

  const aliceReg = await json(register, "/api/auth/register", {
    name: "Alice",
    email: aliceEmail,
    password: "alice-pass-1",
  });
  assert(aliceReg.status === 201, `alice register ${aliceReg.status}`);
  const aliceCookie = cookieFrom(aliceReg.response);
  assert(
    (aliceReg.data.viewer as { email?: string }).email === aliceEmail,
    "alice viewer email",
  );
  assert(!JSON.stringify(aliceReg.data).includes("password"), "register leaked password");

  const bobReg = await json(register, "/api/auth/register", {
    name: "Bob",
    email: bobEmail,
    password: "bob-pass-22",
  });
  assert(bobReg.status === 201, `bob register ${bobReg.status}`);
  const bobCookie = cookieFrom(bobReg.response);

  const dup = await json(register, "/api/auth/register", {
    email: aliceEmail.toUpperCase(),
    password: "another-password",
  });
  assert(dup.status === 409, `duplicate email ${dup.status}`);

  const badLogin = await json(login, "/api/auth/login", {
    email: aliceEmail,
    password: "wrong-password",
  });
  assert(badLogin.status === 401, `bad login ${badLogin.status}`);

  const guestList = await getPeople();
  assert(guestList.status === 401, `guest people ${guestList.status}`);

  const alicePerson = await json(
    createPerson,
    "/api/people",
    { name: "Mom", relationship: "parent", interests: "gardening" },
    aliceCookie,
  );
  assert(alicePerson.status === 201, `alice create ${alicePerson.status}`);
  const momId = (alicePerson.data.person as { id: string }).id;

  const bobPerson = await json(
    createPerson,
    "/api/people",
    { name: "Dad", relationship: "parent" },
    bobCookie,
  );
  assert(bobPerson.status === 201, `bob create ${bobPerson.status}`);
  const dadId = (bobPerson.data.person as { id: string }).id;

  const aliceList = await getPeople(aliceCookie);
  assert(aliceList.status === 200, "alice list");
  assert(aliceList.data.people?.length === 1, "alice count");
  assert(aliceList.data.people?.[0]?.name === "Mom", "alice sees Mom");

  const bobList = await getPeople(bobCookie);
  assert(bobList.data.people?.length === 1, "bob count");
  assert(bobList.data.people?.[0]?.name === "Dad", "bob sees Dad");

  const bobReadsMom = await deletePerson(
    new Request(`http://127.0.0.1:3000/api/people/${momId}`, {
      method: "DELETE",
      headers: { cookie: bobCookie },
    }),
    { params: Promise.resolve({ id: momId }) },
  );
  assert(bobReadsMom.status === 404, `bob delete mom ${bobReadsMom.status}`);

  const bobSavesOnMom = await saveGift(
    new Request(`http://127.0.0.1:3000/api/people/${momId}/gifts`, {
      method: "POST",
      headers: {
        cookie: bobCookie,
        "content-type": "application/json",
      },
      body: JSON.stringify({ title: "Sneaky gift" }),
    }),
    { params: Promise.resolve({ id: momId }) },
  );
  assert(bobSavesOnMom.status === 404, `bob gift on mom ${bobSavesOnMom.status}`);

  const bobThumb = await json(
    feedback,
    "/api/feedback",
    { personId: momId, vote: "up", idea: { name: "Garden gloves" } },
    bobCookie,
  );
  assert(bobThumb.status === 404, `bob feedback ${bobThumb.status}`);

  const aliceStill = await getPeople(aliceCookie);
  assert(aliceStill.data.people?.[0]?.id === momId, "mom still alice's");

  const signedOut = await logout(
    new Request("http://127.0.0.1:3000/api/auth/logout", {
      method: "POST",
      headers: { cookie: aliceCookie },
    }),
  );
  assert(signedOut.status === 200, "logout");
  const afterLogout = await getPeople(aliceCookie);
  assert(afterLogout.status === 401, `after logout ${afterLogout.status}`);

  const aliceBack = await json(login, "/api/auth/login", {
    email: `  ${aliceEmail.toUpperCase()}  `,
    password: "alice-pass-1",
  });
  assert(aliceBack.status === 200, `alice login ${aliceBack.status}`);
  const aliceAgain = cookieFrom(aliceBack.response);
  const meRes = await me(
    new Request("http://127.0.0.1:3000/api/me", {
      headers: { cookie: aliceAgain },
    }),
  );
  const meData = (await meRes.json()) as {
    signedIn?: boolean;
    viewer?: { name?: string; email?: string };
  };
  assert(meData.signedIn === true, "me signed in");
  assert(meData.viewer?.name === "Alice", "me name");
  const restored = await getPeople(aliceAgain);
  assert(restored.data.people?.[0]?.name === "Mom", "mom restored");
  assert(!JSON.stringify(restored.data).includes(dadId), "alice has no dad id");

  const guestSearch = await gifts(
    new Request("http://127.0.0.1:3000/api/gifts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query: "" }),
    }),
  );
  assert(guestSearch.status !== 401, `guest search was ${guestSearch.status}`);
  assert(guestSearch.status === 400, `guest search ${guestSearch.status}`);

  console.log("account scope ok", { momId, dadId });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
