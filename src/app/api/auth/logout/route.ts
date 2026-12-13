import { clearSessionCookie, revokeSession } from "@/lib/accounts";
import { jsonPrivate } from "@/lib/auth";

export async function POST(request: Request) {
  try {
    await revokeSession(request);
  } catch (error) {
    console.error(
      "Logout failed",
      error instanceof Error ? error.name : "unknown",
    );
  }
  return jsonPrivate(
    { signedIn: false, viewer: null },
    { headers: { "set-cookie": clearSessionCookie(request) } },
  );
}
