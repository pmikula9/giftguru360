"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PersonForm } from "@/components/PersonForm";
import { SignInPrompt } from "@/components/SignInPrompt";
import { SiteHeader } from "@/components/SiteHeader";
import { personSearchHref } from "@/lib/person-search-query";
import {
  emptyPersonForm,
  personFormFromProfile,
  type IdeaFeedbackSummary,
  type PersonFormValues,
  type PersonProfile,
  type SavedGift,
} from "@/lib/profile-types";

function formatPrice(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);
}

function GiftThumb({ imageUrl }: { imageUrl: string | null }) {
  const [failed, setFailed] = useState(false);
  // Photos are nice-to-have: missing or broken URLs → text-only saved card.
  if (!imageUrl || failed) return null;

  return (
    <div className="product-thumb">
      <img
        src={imageUrl}
        alt=""
        width={72}
        height={72}
        className="product-thumb__img"
        onError={() => setFailed(true)}
      />
    </div>
  );
}

export function PersonDetail({ personId }: { personId: string }) {
  const [person, setPerson] = useState<PersonProfile | null>(null);
  const [gifts, setGifts] = useState<SavedGift[]>([]);
  const [feedback, setFeedback] = useState<IdeaFeedbackSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<PersonFormValues>(emptyPersonForm());
  const [busy, setBusy] = useState(false);
  const [needsAuth, setNeedsAuth] = useState(false);

  async function load() {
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
        setPerson(null);
        setGifts([]);
        setFeedback([]);
        return;
      }
      const response = await fetch(`/api/people/${personId}`, {
        cache: "no-store",
        credentials: "same-origin",
      });
      const data = (await response.json()) as {
        person?: PersonProfile;
        gifts?: SavedGift[];
        feedback?: IdeaFeedbackSummary[];
        error?: string;
      };
      if (response.status === 401) {
        setNeedsAuth(true);
        setPerson(null);
        setGifts([]);
        setFeedback([]);
        return;
      }
      setNeedsAuth(false);
      if (!response.ok || !data.person) {
        setError(data.error || "Person not found.");
        setPerson(null);
        setGifts([]);
        setFeedback([]);
        return;
      }
      setPerson(data.person);
      setGifts(data.gifts ?? []);
      setFeedback(data.feedback ?? []);
      setForm(personFormFromProfile(data.person));
    } catch {
      setError("Network hiccup — please try again.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [personId]);

  async function saveEdits() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/people/${personId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = (await response.json()) as {
        person?: PersonProfile;
        error?: string;
      };
      if (!response.ok || !data.person) {
        setError(data.error || "Couldn’t update profile.");
        return;
      }
      setPerson(data.person);
      setEditing(false);
    } catch {
      setError("Network hiccup — please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function removeGift(gift: SavedGift) {
    const ok = window.confirm(`Remove “${gift.title}” from this list?`);
    if (!ok) return;
    setError(null);
    try {
      const response = await fetch(`/api/saved-gifts/${gift.id}`, {
        method: "DELETE",
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(data.error || "Couldn’t remove that gift.");
        return;
      }
      setGifts((prev) => prev.filter((g) => g.id !== gift.id));
      setPerson((prev) =>
        prev
          ? {
              ...prev,
              giftCount: Math.max(0, (prev.giftCount ?? 1) - 1),
            }
          : prev,
      );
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
        <Link
          href="/people"
          className="text-sm font-medium text-mist underline decoration-champagne/50 underline-offset-4 hover:text-champagne"
        >
          ← All people
        </Link>

        {loading ? (
          <p className="mt-8 text-mist">Loading profile…</p>
        ) : needsAuth ? (
          <div className="mt-8">
            <SignInPrompt nextPath={`/people/${personId}`} />
          </div>
        ) : !person ? (
          <p className="mt-8 text-[color:var(--danger)]" role="alert">
            {error || "Person not found."}
          </p>
        ) : (
          <>
            <p className="rise mt-6 text-sm tracking-[0.16em] text-champagne uppercase">
              {person.relationship || "Gift list"}
            </p>
            <h1 className="rise rise-delay-1 mt-2 font-[family-name:var(--font-fraunces)] text-[clamp(2rem,6vw,3.25rem)] leading-tight text-foam">
              {person.name}
            </h1>
            <p className="rise rise-delay-2 mt-3 text-text-muted">
              {gifts.length === 1
                ? "1 saved gift idea"
                : `${gifts.length} saved gift ideas`}
            </p>

            <div className="rise rise-delay-3 mt-6 flex flex-wrap gap-2">
              <Link
                href={personSearchHref(person)}
                className="cta-btn inline-flex h-10 items-center rounded-xl px-5 text-sm"
              >
                Find gifts
              </Link>
              <button
                type="button"
                className="similar-btn h-10 rounded-xl px-4 text-sm"
                onClick={() => setEditing((v) => !v)}
              >
                {editing ? "Hide edit" : "Edit profile"}
              </button>
              <Link href="/" className="ghost-btn inline-flex h-10 items-center text-sm">
                Open search
              </Link>
            </div>

            {(person.birthday ||
              person.budgetRange ||
              person.occasions ||
              person.interests ||
              person.hobbies ||
              person.dislikes ||
              person.sizes ||
              person.notes) &&
            !editing ? (
              <dl className="fade mt-8 grid gap-3 text-sm sm:grid-cols-2">
                {person.birthday ? (
                  <div>
                    <dt className="text-xs tracking-[0.12em] text-sage uppercase">
                      Birthday
                    </dt>
                    <dd className="mt-1 text-foam">{person.birthday}</dd>
                  </div>
                ) : null}
                {person.budgetRange ? (
                  <div>
                    <dt className="text-xs tracking-[0.12em] text-sage uppercase">
                      Price range
                    </dt>
                    <dd className="mt-1 text-foam">{person.budgetRange}</dd>
                  </div>
                ) : null}
                {person.occasions ? (
                  <div>
                    <dt className="text-xs tracking-[0.12em] text-sage uppercase">
                      Occasions
                    </dt>
                    <dd className="mt-1 text-foam">{person.occasions}</dd>
                  </div>
                ) : null}
                {person.interests ? (
                  <div>
                    <dt className="text-xs tracking-[0.12em] text-sage uppercase">
                      Likes
                    </dt>
                    <dd className="mt-1 text-foam">{person.interests}</dd>
                  </div>
                ) : null}
                {person.hobbies ? (
                  <div>
                    <dt className="text-xs tracking-[0.12em] text-sage uppercase">
                      Hobbies
                    </dt>
                    <dd className="mt-1 text-foam">{person.hobbies}</dd>
                  </div>
                ) : null}
                {person.dislikes ? (
                  <div>
                    <dt className="text-xs tracking-[0.12em] text-sage uppercase">
                      Avoid
                    </dt>
                    <dd className="mt-1 text-foam">{person.dislikes}</dd>
                  </div>
                ) : null}
                {person.sizes ? (
                  <div>
                    <dt className="text-xs tracking-[0.12em] text-sage uppercase">
                      Sizes
                    </dt>
                    <dd className="mt-1 text-foam">{person.sizes}</dd>
                  </div>
                ) : null}
                {person.notes ? (
                  <div className="sm:col-span-2">
                    <dt className="text-xs tracking-[0.12em] text-sage uppercase">
                      Notes
                    </dt>
                    <dd className="mt-1 text-text-muted">{person.notes}</dd>
                  </div>
                ) : null}
              </dl>
            ) : null}

            {editing ? (
              <div className="fade mt-6">
                <PersonForm
                  values={form}
                  onChange={setForm}
                  onSubmit={() => void saveEdits()}
                  onCancel={() => setEditing(false)}
                  submitLabel="Save profile"
                  busy={busy}
                />
              </div>
            ) : null}

            {error ? (
              <p className="mt-5 text-sm text-[color:var(--danger)]" role="alert">
                {error}
              </p>
            ) : null}

            {feedback.length > 0 ? (
              <section className="mt-10">
                <h2 className="font-[family-name:var(--font-fraunces)] text-2xl text-foam">
                  Taste memory
                </h2>
                <p className="mt-2 text-sm text-text-muted">
                  Thumbs from gift searches — used to steer future ideas for{" "}
                  {person.name}.
                </p>
                <ul className="mt-4 grid list-none gap-2 p-0 sm:grid-cols-2">
                  {feedback.slice(0, 16).map((item) => (
                    <li
                      key={item.id}
                      className="rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-3 text-sm"
                    >
                      <p className="text-xs tracking-[0.12em] uppercase text-sage">
                        {item.vote === "up" ? "More like this" : "Less like this"}
                        {item.category ? ` · ${item.category}` : ""}
                      </p>
                      <p className="mt-1 font-medium text-foam">{item.title}</p>
                      {item.brand || item.primaryAngle ? (
                        <p className="mt-1 text-xs text-mist">
                          {[item.brand, item.primaryAngle].filter(Boolean).join(" · ")}
                        </p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            <section className="mt-10">
              <h2 className="font-[family-name:var(--font-fraunces)] text-2xl text-foam">
                Saved ideas
              </h2>
              {gifts.length === 0 ? (
                <p className="mt-4 text-text-muted">
                  Nothing saved yet. Search for gifts and tap <em>Save to list</em>{" "}
                  on an idea.
                </p>
              ) : (
                <ul className="mt-6 grid list-none gap-4 p-0">
                  {gifts.map((gift, index) => {
                    const buyUrl = gift.buyUrl || null;
                    const hasBuy = Boolean(buyUrl);
                    const titleClass = hasBuy
                      ? "font-[family-name:var(--font-fraunces)] text-xl text-foam"
                      : "font-[family-name:var(--font-fraunces)] text-[1.35rem] leading-snug text-foam";
                    const notesClass = hasBuy
                      ? "mt-2 text-sm leading-relaxed text-text-muted"
                      : "mt-3 text-[1.02rem] leading-relaxed text-foam/90";
                    return (
                    <li
                      key={gift.id}
                      className={
                        hasBuy
                          ? "result-card result-card--shoppable fade p-5"
                          : "result-card result-card--idea fade p-5"
                      }
                      style={{ animationDelay: `${0.05 * index}s` }}
                    >
                      {hasBuy && buyUrl ? (
                        <a
                          href={buyUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="result-card__buy-hit flex gap-3.5"
                          aria-label={`Open product page for ${gift.title}`}
                        >
                          <GiftThumb imageUrl={gift.imageUrl} />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-3">
                              <h3 className={titleClass}>{gift.title}</h3>
                              {gift.priceApprox != null ? (
                                <p className="shrink-0 font-medium text-champagne">
                                  ~{formatPrice(gift.priceApprox)}
                                </p>
                              ) : null}
                            </div>
                            {gift.notes ? (
                              <p className={notesClass}>{gift.notes}</p>
                            ) : null}
                          </div>
                        </a>
                      ) : (
                        <div className="flex gap-3.5">
                          <GiftThumb imageUrl={gift.imageUrl} />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-3">
                              <h3 className={titleClass}>{gift.title}</h3>
                              {gift.priceApprox != null ? (
                                <p className="shrink-0 font-medium text-champagne">
                                  ~{formatPrice(gift.priceApprox)}
                                </p>
                              ) : null}
                            </div>
                            {gift.notes ? (
                              <p className={notesClass}>{gift.notes}</p>
                            ) : null}
                            <p className="idea-lookup-hint mt-3 text-sm text-mist">
                              Look up this idea — search the brand and product details above.
                            </p>
                          </div>
                        </div>
                      )}
                      <div className="result-card__actions mt-4 flex flex-wrap gap-2">
                            {hasBuy && buyUrl ? (
                              <a
                                href={buyUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="buy-link inline-flex h-10 items-center rounded-xl px-4 text-sm"
                              >
                                {gift.storeName
                                  ? `Buy at ${gift.storeName}`
                                  : "Buy"}
                                <span aria-hidden="true" className="ml-1">
                                  ↗
                                </span>
                              </a>
                            ) : null}
                            <button
                              type="button"
                              className="ghost-btn h-10 px-4 text-sm"
                              onClick={() => void removeGift(gift)}
                            >
                              Remove
                            </button>
                      </div>
                    </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </>
        )}
      </main>

      <footer className="relative z-10 border-t border-white/10 px-5 py-8 text-center text-sm text-text-muted sm:px-8">
        GiftGuru360 · saved lists stay with your account
      </footer>
    </div>
  );
}
