"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { useSearchParams } from "next/navigation";
import { SiteHeader } from "@/components/SiteHeader";

type Mode = "login" | "register";

function safeNextPath(raw: string | null): string {
  if (!raw) return "/people";
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) {
    return "/people";
  }
  if (raw.includes("\\") || raw.includes("://")) return "/people";
  if (raw.startsWith("/login") || raw.startsWith("/register")) return "/people";
  return raw;
}

export function AuthScreen({ mode }: { mode: Mode }) {
  const params = useSearchParams();
  const nextPath = safeNextPath(params.get("next"));
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const isRegister = mode === "register";

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (isRegister && password !== confirm) {
      setError("Those passwords don’t match.");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch(isRegister ? "/api/auth/register" : "/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(
          isRegister ? { name, email, password } : { email, password },
        ),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(data.error || "Couldn’t sign you in.");
        return;
      }
      window.location.assign(nextPath);
    } catch {
      setError("Network hiccup — please try again.");
    } finally {
      setBusy(false);
    }
  }

  const switchHref = `${isRegister ? "/login" : "/register"}?next=${encodeURIComponent(nextPath)}`;

  return (
    <div className="relative isolate flex min-h-[100svh] flex-col overflow-hidden">
      <div className="atmosphere" aria-hidden="true">
        <div className="atmosphere__wash" />
        <div className="atmosphere__ribbons" />
        <div className="atmosphere__glow" />
        <div className="atmosphere__grain" />
      </div>

      <SiteHeader />

      <main className="relative z-10 mx-auto w-full max-w-md flex-1 px-5 pb-16 pt-12 sm:px-8">
        <p className="text-sm tracking-[0.16em] text-champagne uppercase">
          Your account
        </p>
        <h1 className="mt-2 font-[family-name:var(--font-fraunces)] text-[clamp(2rem,6vw,3rem)] leading-tight text-foam">
          {isRegister ? "Create an account" : "Sign in"}
        </h1>
        <p className="mt-4 text-sm leading-relaxed text-text-muted">
          {isRegister
            ? "Save people and gift lists on this account. You’ll only see the profiles you create."
            : "Sign in to see the people and gift lists you saved. Search works without an account."}
        </p>

        <form onSubmit={onSubmit} className="search-shell mt-8 space-y-4 rounded-[1.4rem] p-5">
          {isRegister ? (
            <label className="block">
              <span className="mb-1.5 block text-xs tracking-[0.12em] text-sage uppercase">
                Name
              </span>
              <input
                className="field-input"
                value={name}
                onChange={(event) => setName(event.target.value)}
                autoComplete="name"
                maxLength={80}
                placeholder="What should we call you?"
              />
            </label>
          ) : null}
          <label className="block">
            <span className="mb-1.5 block text-xs tracking-[0.12em] text-sage uppercase">
              Email
            </span>
            <input
              className="field-input"
              type="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              maxLength={254}
              placeholder="you@example.com"
            />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs tracking-[0.12em] text-sage uppercase">
              Password
            </span>
            <input
              className="field-input"
              type="password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete={isRegister ? "new-password" : "current-password"}
              minLength={8}
              maxLength={128}
              placeholder={isRegister ? "At least 8 characters" : "Your password"}
            />
          </label>
          {isRegister ? (
            <label className="block">
              <span className="mb-1.5 block text-xs tracking-[0.12em] text-sage uppercase">
                Confirm password
              </span>
              <input
                className="field-input"
                type="password"
                required
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
                autoComplete="new-password"
                minLength={8}
                maxLength={128}
                placeholder="Type it again"
              />
            </label>
          ) : null}

          {error ? (
            <p className="text-sm text-[color:var(--danger)]" role="alert">
              {error}
            </p>
          ) : null}

          <button
            type="submit"
            className="cta-btn h-11 w-full rounded-xl"
            disabled={busy}
          >
            {busy ? "Please wait…" : isRegister ? "Create account" : "Sign in"}
          </button>
        </form>

        <p className="mt-5 text-sm text-text-muted">
          {isRegister ? (
            <>
              Already have an account?{" "}
              <Link href={switchHref} className="text-champagne underline underline-offset-4">
                Sign in
              </Link>
            </>
          ) : (
            <>
              New here?{" "}
              <Link href={switchHref} className="text-champagne underline underline-offset-4">
                Create an account
              </Link>
            </>
          )}
        </p>
        <p className="mt-3 text-sm text-text-muted">
          <Link href="/" className="text-mist underline decoration-champagne/40 underline-offset-4 hover:text-champagne">
            Back to search
          </Link>
          {" "}
          — no account needed.
        </p>
      </main>
    </div>
  );
}
