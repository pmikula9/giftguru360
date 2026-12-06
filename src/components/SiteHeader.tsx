"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { ViewerSummary } from "@/lib/profile-types";

export function SiteHeader({ active }: { active?: "search" | "people" }) {
  const [viewer, setViewer] = useState<ViewerSummary | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch("/api/me", { cache: "no-store" });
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

  return (
    <header className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-5 pt-6 sm:px-8">
      <div className="min-w-0">
        <Link
          href="/"
          className="font-[family-name:var(--font-fraunces)] text-sm tracking-[0.18em] text-champagne uppercase"
        >
          giftguru360.com
        </Link>
        {loaded && viewer?.simulated ? (
          <p className="mt-1 text-[0.7rem] text-text-muted">
            Local preview · simulated sign-in
          </p>
        ) : null}
      </div>
      <nav className="flex shrink-0 items-center gap-2 sm:gap-3" aria-label="Main">
        <Link
          href="/"
          className={
            active === "search"
              ? "nav-link nav-link--active"
              : "nav-link"
          }
        >
          Search
        </Link>
        <Link
          href="/people"
          className={
            active === "people"
              ? "nav-link nav-link--active"
              : "nav-link"
          }
        >
          People
        </Link>
        {loaded && viewer ? (
          <span className="hidden max-w-[10rem] truncate text-xs text-mist sm:inline">
            {viewer.name}
          </span>
        ) : null}
      </nav>
    </header>
  );
}
