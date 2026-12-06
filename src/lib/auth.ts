import {
  getIdentity,
  requireIdentity,
  type PersonIdentity,
} from "../../cursor/identity";

export type ViewerSummary = {
  name: string;
  email: string;
  simulated: boolean;
};

const noStore = { "cache-control": "private, no-store" };

export function jsonPrivate(data: unknown, init?: ResponseInit): Response {
  const headers = new Headers(init?.headers);
  headers.set("cache-control", "private, no-store");
  return Response.json(data, { ...init, headers });
}

/** Require a signed-in person (not an API key). Returns identity or a Response. */
export async function requirePerson(
  request: Request,
): Promise<PersonIdentity | Response> {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) {
    return Response.json(
      { error: "Sign in to continue.", reason: "unauthorized" },
      { status: 401, headers: noStore },
    );
  }
  if (identity.kind !== "person") {
    return Response.json(
      { error: "This action needs a signed-in person.", reason: "not_a_person" },
      { status: 403, headers: noStore },
    );
  }
  return identity;
}

export async function optionalViewer(
  request: Request,
): Promise<ViewerSummary | null> {
  const identity = await getIdentity(request);
  if (!identity.verified || identity.kind !== "person") return null;
  return {
    name: identity.name || "You",
    email: identity.email,
    simulated: identity.simulated,
  };
}

export function newId(): string {
  return crypto.randomUUID();
}
