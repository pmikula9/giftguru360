"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { ViewerSummary } from "@/lib/profile-types";

function headerNextPath(pathname: string): string {
  if (
    !pathname ||
    pathname.startsWith("/login") ||
    pathname.startsWith("/register")
  ) {
    return "/people";
  }
  return pathname;
}

export function SiteHeader({ active }: { active?: "search" | "people" }) {
  const [viewer, setViewer] = useState<ViewerSummary | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [signInHref, setSignInHref] = useState("/login?next=%2Fpeople");

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch("/api/me", {
          cache: "no-store",
          credentials: "same-origin",
        });
        const data = (await response.json()) as {
          signedIn?: boolean;
          viewer?: ViewerSummary | null;
        };
        if (!cancelled && data.signedIn && data.viewer) {
          setViewer(data.viewer);
        }
      } catch {
        // Keep header usable even if /api/me fails.
      } finally {
        if (!cancelled) setLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const path = window.location.pathname + window.location.search;
    setSignInHref(
      `/login?next=${encodeURIComponent(headerNextPath(path))}`,
    );
  }, []);

  async function signOut() {
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
      });
    } catch {
      // Still leave the page so a stale header doesn’t linger.
    }
    window.location.assign("/");
  }

  return (
    <header className="relative z-10 mx-auto flex w-full max-w-6xl flex-col items-start gap-3 px-5 pt-6 sm:flex-row sm:items-center sm:justify-between sm:px-8">
      <div className="min-w-0 max-w-full">
        <Link
          href="/"
          className="font-[family-name:var(--font-fraunces)] text-sm tracking-[0.18em] text-champagne uppercase"
        >
          giftguru360.com
        </Link>
      </div>
      <nav
        className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:justify-end sm:gap-3"
        aria-label="Main"
      >
        <Link
          href="/"
          className={active === "search" ? "nav-link nav-link--active" : "nav-link"}
        >
          Search
        </Link>
        <Link
          href="/people"
          className={active === "people" ? "nav-link nav-link--active" : "nav-link"}
        >
          People
        </Link>
        {loaded && viewer ? (
          <>
            <span className="hidden max-w-[10rem] truncate text-sm text-mist sm:inline">
              {viewer.name}
            </span>
            <button type="button" className="nav-link" onClick={() => void signOut()}>
              Sign out
            </button>
          </>
        ) : loaded ? (
          <Link href={signInHref} className="nav-link">
            Sign in
          </Link>
        ) : null}
      </nav>
    </header>
  );
}
