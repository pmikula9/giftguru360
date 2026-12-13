import {
  accountDisplayName,
  checkPassword,
  normalizeEmail,
  registerAccount,
  sessionCookie,
} from "@/lib/accounts";
import { allowAuthAttempt } from "@/lib/auth-rate-limit";
import { clientIp, jsonPrivate, viewerOf } from "@/lib/auth";
import { trimField } from "@/lib/people";

const REGISTER_WINDOW_MS = 60 * 60_000;
const REGISTER_MAX = 5;

export async function POST(request: Request) {
  if (
    !allowAuthAttempt(
      `register:ip:${clientIp(request)}`,
      REGISTER_MAX,
      REGISTER_WINDOW_MS,
    )
  ) {
    return jsonPrivate(
      { error: "Too many accounts created from here. Wait a bit and try again." },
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
  if (!email) {
    return jsonPrivate({ error: "Enter a valid email address." }, { status: 400 });
  }

  const password = checkPassword(body.password);
  if (!password.ok) {
    return jsonPrivate({ error: password.error }, { status: 400 });
  }

  const name = accountDisplayName(trimField(body.name, 80), email);

  try {
    const result = await registerAccount({
      email,
      password: password.password,
      name,
    });
    if (!result.ok) {
      return jsonPrivate({ error: result.error }, { status: result.status });
    }
    return jsonPrivate(
      { signedIn: true, viewer: viewerOf(result.account) },
      {
        status: 201,
        headers: { "set-cookie": sessionCookie(result.token, request) },
      },
    );
  } catch (error) {
    console.error(
      "Register failed",
      error instanceof Error ? error.name : "unknown",
    );
    return jsonPrivate(
      { error: "Couldn’t create that account." },
      { status: 500 },
    );
  }
}
