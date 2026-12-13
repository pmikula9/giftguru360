import { accountFromRequest, type Account } from "./accounts";
import type { ViewerSummary } from "./profile-types";

const noStore = { "cache-control": "private, no-store" };

export function jsonPrivate(data: unknown, init?: ResponseInit): Response {
  const headers = new Headers(init?.headers);
  headers.set("cache-control", "private, no-store");
  return Response.json(data, { ...init, headers });
}

export function viewerOf(account: Account): ViewerSummary {
  return {
    name: account.name || "You",
    email: account.email,
  };
}

/** Require a signed-in app account. Returns the account or a Response. */
export async function requireAccount(
  request: Request,
): Promise<Account | Response> {
  let account: Account | null;
  try {
    account = await accountFromRequest(request);
  } catch (error) {
    console.error(
      "Session lookup failed",
      error instanceof Error ? error.name : "unknown",
    );
    return jsonPrivate(
      { error: "Couldn’t check your session." },
      { status: 500, headers: noStore },
    );
  }
  if (!account) {
    return jsonPrivate(
      {
        error: "Sign in to see the people you saved.",
        reason: "unauthorized",
      },
      { status: 401, headers: noStore },
    );
  }
  return account;
}

/**
 * Signed-in account when the session cookie is valid; null for guests.
 * Gift search uses this so visitors can search without an account.
 */
export async function optionalAccount(request: Request): Promise<Account | null> {
  try {
    return await accountFromRequest(request);
  } catch (error) {
    console.error(
      "Session lookup failed",
      error instanceof Error ? error.name : "unknown",
    );
    return null;
  }
}

export async function optionalViewer(
  request: Request,
): Promise<ViewerSummary | null> {
  const account = await optionalAccount(request);
  if (!account) return null;
  return viewerOf(account);
}

/**
 * Client IP for anonymous rate limits.
 * Prefer host-set headers. Never trust the left-most X-Forwarded-For hop —
 * clients can spoof that when the platform appends the real peer.
 */
export function clientIp(request: Request): string {
  const real = request.headers.get("x-real-ip")?.trim();
  if (real) return sanitizeIp(real);

  const vercel = request.headers.get("x-vercel-forwarded-for")?.trim();
  if (vercel) {
    const hop = vercel.split(",")[0]?.trim();
    if (hop) return sanitizeIp(hop);
  }

  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const hops = forwarded
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    const last = hops[hops.length - 1];
    if (last) return sanitizeIp(last);
  }

  return "unknown";
}

function sanitizeIp(value: string): string {
  return value.slice(0, 64);
}

export function newId(): string {
  return crypto.randomUUID();
}
