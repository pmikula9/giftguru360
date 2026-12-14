"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PersonForm } from "@/components/PersonForm";
import { SignInPrompt } from "@/components/SignInPrompt";
import { SiteHeader } from "@/components/SiteHeader";
import { personSearchHref } from "@/lib/person-search-query";
import {
  emptyPersonForm,
  type PersonFormValues,
  type PersonProfile,
} from "@/lib/profile-types";

export function PeopleManager() {
  const [people, setPeople] = useState<PersonProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<PersonFormValues>(emptyPersonForm());
  const [busy, setBusy] = useState(false);
  const [needsAuth, setNeedsAuth] = useState(false);

  async function loadPeople() {
    setLoading(true);
    setError(null);
    try {
      const meResponse = await fetch("/api/me", {
        cache: "no-store",
        credentials: "same-origin",
      });
      const me = (await meResponse.json()) as { signedIn?: boolean };
      if (!me.signedIn) {
        setNeedsAuth(true);
        setPeople([]);
        return;
      }
      const response = await fetch("/api/people", {
        cache: "no-store",
        credentials: "same-origin",
      });
      const data = (await response.json()) as {
        people?: PersonProfile[];
        error?: string;
      };
      if (response.status === 401) {
        setNeedsAuth(true);
        setPeople([]);
        return;
      }
      setNeedsAuth(false);
      if (!response.ok) {
        setError(data.error || "Couldn’t load people.");
        setPeople([]);
        return;
      }
      setPeople(data.people ?? []);
    } catch {
      setError("Network hiccup — please try again.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadPeople();
  }, []);

  async function createPerson() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/people", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(form),
      });
      const data = (await response.json()) as {
        person?: PersonProfile;
        error?: string;
      };
      if (response.status === 401) {
        setNeedsAuth(true);
        return;
      }
      if (!response.ok || !data.person) {
        setError(data.error || "Couldn’t create that person.");
        return;
      }
      setPeople((prev) =>
        [...prev, data.person!].sort((a, b) => a.name.localeCompare(b.name)),
      );
      setForm(emptyPersonForm());
      setShowForm(false);
    } catch {
      setError("Network hiccup — please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function deletePerson(person: PersonProfile) {
    const ok = window.confirm(
      `Delete ${person.name}? Their saved gift list will be removed too.`,
    );
    if (!ok) return;
    setError(null);
    try {
      const response = await fetch(`/api/people/${person.id}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      const data = (await response.json()) as { error?: string };
      if (response.status === 401) {
        setNeedsAuth(true);
        return;
      }
      if (!response.ok) {
        setError(data.error || "Couldn’t delete that person.");
        return;
      }
      setPeople((prev) => prev.filter((p) => p.id !== person.id));
    } catch {
      setError("Network hiccup — please try again.");
    }
  }

  return (
    <div className="relative isolate flex min-h-[100svh] flex-col overflow-hidden">
      <div className="atmosphere" aria-hidden="true">
        <div className="atmosphere__wash" />
        <div className="atmosphere__ribbons" />
        <div className="atmosphere__glow" />
        <div className="atmosphere__grain" />
      </div>

      <SiteHeader active="people" />

      <main className="relative z-10 mx-auto w-full max-w-3xl flex-1 px-5 pb-16 pt-10 sm:px-8">
        <p className="rise text-sm tracking-[0.16em] text-champagne uppercase">
          Your circle
        </p>
        <h1 className="rise rise-delay-1 mt-2 font-[family-name:var(--font-fraunces)] text-[clamp(2rem,6vw,3.25rem)] leading-tight text-foam">
          People you buy gifts for
        </h1>
        <p className="rise rise-delay-2 mt-4 max-w-xl text-base leading-relaxed text-text-muted">
          Save birthday, budget, likes, and a few specifics — then Find gifts
          from that profile. Each account only sees the people it saved.
        </p>

        {loading ? (
          <p className="mt-8 text-mist">Loading people…</p>
        ) : needsAuth ? (
          <div className="rise rise-delay-3 mt-8">
            <SignInPrompt />
          </div>
        ) : (
          <>
        <div className="rise rise-delay-3 mt-8 flex flex-wrap gap-3">
          <button
            type="button"
            className="cta-btn inline-flex h-11 items-center rounded-xl px-5"
            onClick={() => {
              setShowForm((open) => !open);
              setForm(emptyPersonForm());
            }}
          >
            {showForm ? "Hide form" : "Add a person"}
          </button>
          <Link href="/" className="ghost-btn inline-flex h-11 items-center">
            Back to search
          </Link>
        </div>

        {showForm ? (
          <div className="fade mt-6">
            <PersonForm
              values={form}
              onChange={setForm}
              onSubmit={() => void createPerson()}
              onCancel={() => setShowForm(false)}
              submitLabel="Create profile"
              busy={busy}
            />
          </div>
        ) : null}

        {error ? (
          <p className="mt-5 text-sm text-[color:var(--danger)]" role="alert">
            {error}
          </p>
        ) : null}

        <section className="mt-10" aria-live="polite">
          {people.length === 0 ? (
            <p className="text-text-muted">
              No profiles yet. Add someone important, then save gift ideas from
              search results onto their list.
            </p>
          ) : (
            <ul className="grid list-none gap-3 p-0">
              {people.map((person, index) => (
                <li
                  key={person.id}
                  className="result-card fade p-5"
                  style={{ animationDelay: `${0.05 * index}s` }}
                >
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <h2 className="font-[family-name:var(--font-fraunces)] text-2xl text-foam">
                        <Link
                          href={`/people/${person.id}`}
                          className="hover:text-champagne"
                        >
                          {person.name}
                        </Link>
                      </h2>
                      <p className="mt-1 text-sm text-mist">
                        {[
                          person.relationship || null,
                          typeof person.giftCount === "number"
                            ? person.giftCount === 1
                              ? "1 saved idea"
                              : `${person.giftCount} saved ideas`
                            : null,
                        ]
                          .filter(Boolean)
                          .join(" · ") || "No details yet"}
                      </p>
                      {person.interests || person.budgetRange || person.birthday ? (
                        <p className="mt-2 text-sm text-text-muted">
                          {[
                            person.birthday ? `Birthday ${person.birthday}` : null,
                            person.budgetRange || null,
                            person.interests ? `Likes ${person.interests}` : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Link
                        href={personSearchHref(person)}
                        className="cta-btn inline-flex h-10 items-center rounded-xl px-4 text-sm"
                      >
                        Find gifts
                      </Link>
                      <Link
                        href={`/people/${person.id}`}
                        className="similar-btn inline-flex h-10 items-center rounded-xl px-4 text-sm"
                      >
                        Open list
                      </Link>
                      <button
                        type="button"
                        className="ghost-btn h-10 px-4 text-sm"
                        onClick={() => void deletePerson(person)}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
          </>
        )}
      </main>

      <footer className="relative z-10 border-t border-white/10 px-5 py-8 text-center text-sm text-text-muted sm:px-8">
        GiftGuru360 · profiles stay on your account
      </footer>
    </div>
  );
}
