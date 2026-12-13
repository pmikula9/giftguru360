import { createHash, randomBytes } from "node:crypto";
import { sql } from "./db";
import { hashPassword, verifyPassword } from "./passwords";

export type Account = {
  id: string;
  email: string;
  name: string;
};

const COOKIE = "gg_session";
const SESSION_SECONDS = 60 * 60 * 24 * 30;

let dummyHash: Promise<string> | undefined;

function dummyPasswordHash(): Promise<string> {
  dummyHash ??= hashPassword("not-a-real-password");
  return dummyHash;
}

export function normalizeEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  if (email.length < 3 || email.length > 254) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}

export function checkPassword(
  value: unknown,
): { ok: true; password: string } | { ok: false; error: string } {
  if (typeof value !== "string" || value.length === 0) {
    return { ok: false, error: "Password is required." };
  }
  if (value.length < 8) {
    return { ok: false, error: "Use at least 8 characters." };
  }
  if (value.length > 128) {
    return { ok: false, error: "Password is too long." };
  }
  return { ok: true, password: value };
}

export function accountDisplayName(name: string, email: string): string {
  if (name) return name;
  const local = email.split("@")[0]?.replace(/[._+-]+/g, " ").trim() ?? "";
  return (local || "You").slice(0, 80);
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "23505"
  );
}

export async function registerAccount(input: {
  email: string;
  password: string;
  name: string;
}): Promise<
  | { ok: true; account: Account; token: string }
  | { ok: false; status: number; error: string }
> {
  const passwordHash = await hashPassword(input.password);
  const id = crypto.randomUUID();
  try {
    const rows = await sql<Account>(
      `insert into accounts (id, email, password_hash, name)
       values ($1, $2, $3, $4)
       returning id, email, name`,
      [id, input.email, passwordHash, input.name],
    );
    const account = rows[0];
    if (!account) {
      return { ok: false, status: 500, error: "Couldn’t create that account." };
    }
    const token = await createSession(account.id);
    return { ok: true, account, token };
  } catch (error) {
    if (isUniqueViolation(error)) {
      return {
        ok: false,
        status: 409,
        error: "An account with that email already exists. Sign in instead.",
      };
    }
    throw error;
  }
}

export async function loginAccount(
  email: string,
  password: string,
): Promise<{ ok: true; account: Account; token: string } | { ok: false }> {
  const rows = await sql<Account & { password_hash: string }>(
    `select id, email, name, password_hash
       from accounts
      where email = $1
      limit 1`,
    [email],
  );
  const row = rows[0];
  const hash = row?.password_hash ?? (await dummyPasswordHash());
  const match = await verifyPassword(password, hash);
  if (!row || !match) return { ok: false };
  const token = await createSession(row.id);
  return {
    ok: true,
    account: { id: row.id, email: row.email, name: row.name },
    token,
  };
}

async function createSession(accountId: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  const tokenHash = hashToken(token);
  const expires = new Date(Date.now() + SESSION_SECONDS * 1000).toISOString();
  await sql(
    `delete from sessions where account_id = $1 and expires_at <= now()`,
    [accountId],
  );
  await sql(
    `insert into sessions (token_hash, account_id, expires_at)
     values ($1, $2, $3)`,
    [tokenHash, accountId, expires],
  );
  return token;
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function readSessionToken(request: Request): string | null {
  const header = request.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() !== COOKIE) continue;
    let value = part.slice(eq + 1).trim();
    if (value.startsWith("\"") && value.endsWith("\"")) {
      value = value.slice(1, -1);
    }
    try {
      value = decodeURIComponent(value);
    } catch {
      return null;
    }
    if (!/^[A-Za-z0-9_-]{20,200}$/.test(value)) return null;
    return value;
  }
  return null;
}

export async function accountFromRequest(
  request: Request,
): Promise<Account | null> {
  const token = readSessionToken(request);
  if (!token) return null;
  const rows = await sql<Account>(
    `select a.id, a.email, a.name
       from sessions s
       join accounts a on a.id = s.account_id
      where s.token_hash = $1 and s.expires_at > now()
      limit 1`,
    [hashToken(token)],
  );
  const row = rows[0];
  if (!row) return null;
  return { id: row.id, email: row.email, name: row.name };
}

export async function revokeSession(request: Request): Promise<void> {
  const token = readSessionToken(request);
  if (!token) return;
  await sql(`delete from sessions where token_hash = $1`, [hashToken(token)]);
}

function requestIsSecure(request: Request): boolean {
  const forwarded = request.headers.get("x-forwarded-proto");
  if (forwarded) return forwarded.split(",")[0]?.trim() === "https";
  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return false;
  }
}

function cookiePair(value: string, request: Request, maxAge: number): string {
  const parts = [
    `${COOKIE}=${value}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAge}`,
  ];
  if (requestIsSecure(request)) parts.push("Secure");
  return parts.join("; ");
}

export function sessionCookie(token: string, request: Request): string {
  return cookiePair(token, request, SESSION_SECONDS);
}

export function clearSessionCookie(request: Request): string {
  return cookiePair("", request, 0);
}
