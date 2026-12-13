import {
  checkPassword,
  loginAccount,
  normalizeEmail,
  sessionCookie,
} from "@/lib/accounts";
import { allowAuthAttempt } from "@/lib/auth-rate-limit";
import { clientIp, jsonPrivate, viewerOf } from "@/lib/auth";

const LOGIN_WINDOW_MS = 15 * 60_000;
const LOGIN_MAX = 10;

export async function POST(request: Request) {
  const ip = clientIp(request);
  if (!allowAuthAttempt(`login:ip:${ip}`, LOGIN_MAX, LOGIN_WINDOW_MS)) {
    return jsonPrivate(
      { error: "Too many sign-in attempts. Wait a few minutes and try again." },
      { status: 429 },
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonPrivate(
      { error: "Enter an email and password." },
      { status: 400 },
    );
  }

  const email = normalizeEmail(body.email);
  const password = checkPassword(body.password);
  if (!email || !password.ok) {
    return jsonPrivate(
      { error: "Email or password doesn’t match." },
      { status: 401 },
    );
  }

  if (!allowAuthAttempt(`login:email:${email}`, LOGIN_MAX, LOGIN_WINDOW_MS)) {
    return jsonPrivate(
      { error: "Too many sign-in attempts. Wait a few minutes and try again." },
      { status: 429 },
    );
  }

  try {
    const result = await loginAccount(email, password.password);
    if (!result.ok) {
      return jsonPrivate(
        { error: "Email or password doesn’t match." },
        { status: 401 },
      );
    }
    return jsonPrivate(
      { signedIn: true, viewer: viewerOf(result.account) },
      { headers: { "set-cookie": sessionCookie(result.token, request) } },
    );
  } catch (error) {
    console.error(
      "Login failed",
      error instanceof Error ? error.name : "unknown",
    );
    return jsonPrivate({ error: "Couldn’t sign you in." }, { status: 500 });
  }
}
