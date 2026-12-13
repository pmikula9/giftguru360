"use client";

import { FormEvent, useEffect, useId, useState } from "react";
import { SignInPrompt } from "@/components/SignInPrompt";
import type { GiftResultIdea } from "@/lib/types";
import type { PersonProfile } from "@/lib/profile-types";

type Props = {
  idea: GiftResultIdea;
  open: boolean;
  onClose: () => void;
  /** When set, pre-select this person in the save dialog (e.g. search-from-profile). */
  preferredPersonId?: string;
  /** Fired after a successful save so the search can link thumbs to that person. */
  onPersonLinked?: (personId: string) => void;
};

export function SaveToListDialog({
  idea,
  open,
  onClose,
  preferredPersonId,
  onPersonLinked,
}: Props) {
  const titleId = useId();
  const [people, setPeople] = useState<PersonProfile[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [personId, setPersonId] = useState("");
  const [newName, setNewName] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [needsAuth, setNeedsAuth] = useState(false);
  const [returnPath, setReturnPath] = useState("/");

  // Load people when the dialog opens. Do not re-run when preferredPersonId
  // changes mid-open (Save → onPersonLinked would wipe the success message).
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setMessage(null);
    setNeedsAuth(false);
    setNewName("");
    setReturnPath(window.location.pathname + window.location.search);
    const preferredAtOpen = preferredPersonId;
    void (async () => {
      try {
        const meResponse = await fetch("/api/me", {
          cache: "no-store",
          credentials: "same-origin",
        });
        const me = (await meResponse.json()) as { signedIn?: boolean };
        if (!me.signedIn) {
          if (!cancelled) {
            setNeedsAuth(true);
            setPeople([]);
          }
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
          if (!cancelled) {
            setNeedsAuth(true);
            setPeople([]);
          }
          return;
        }
        if (!response.ok) {
          if (!cancelled) {
            setError(data.error || "Couldn’t load your people.");
            setPeople([]);
          }
          return;
        }
        if (!cancelled) {
          const list = data.people ?? [];
          setPeople(list);
          const preferred =
            preferredAtOpen && list.some((p) => p.id === preferredAtOpen)
              ? preferredAtOpen
              : list[0]?.id ?? "";
          setPersonId(preferred);
        }
      } catch {
        if (!cancelled) setError("Network hiccup — try again.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only reset on open
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  async function ensurePerson(): Promise<string | null> {
    if (personId) return personId;
    const name = newName.trim();
    if (!name) {
      setError("Choose a person, or type a name to create one.");
      return null;
    }
    const response = await fetch("/api/people", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ name }),
    });
    const data = (await response.json()) as {
      person?: PersonProfile;
      error?: string;
    };
    if (response.status === 401) {
      setNeedsAuth(true);
      return null;
    }
    if (!response.ok || !data.person) {
      setError(data.error || "Couldn’t create that person.");
      return null;
    }
    setPeople((prev) => [...prev, data.person!].sort((a, b) =>
      a.name.localeCompare(b.name),
    ));
    setPersonId(data.person.id);
    return data.person.id;
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const targetId = await ensurePerson();
      if (!targetId) return;

      const response = await fetch(`/api/people/${targetId}/gifts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          title: idea.name,
          imageUrl: idea.imageUrl,
          buyUrl: idea.url,
          priceApprox: idea.priceApprox,
          notes: idea.whyItFits,
          storeName: idea.storeName,
          sourceGiftId: idea.id,
        }),
      });
      const data = (await response.json()) as { error?: string };
      if (response.status === 401) {
        setNeedsAuth(true);
        return;
      }
      if (!response.ok) {
        setError(data.error || "Couldn’t save that gift.");
        return;
      }
      const personName =
        people.find((p) => p.id === targetId)?.name || newName.trim() || "their list";
      setMessage(`Saved to ${personName}’s list.`);
      onPersonLinked?.(targetId);
    } catch {
      setError("Network hiccup — try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="save-dialog-overlay" role="presentation" onClick={onClose}>
      <div
        className="save-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event) => event.stopPropagation()}
      >
        <p className="text-sm tracking-[0.16em] text-champagne uppercase">
          Save gift idea
        </p>
        <h2
          id={titleId}
          className="mt-2 font-[family-name:var(--font-fraunces)] text-2xl text-foam"
        >
          {idea.name}
        </h2>
        <p className="mt-2 text-sm text-text-muted">
          {needsAuth
            ? "Sign in to keep this idea on someone’s list."
            : "Pick someone you buy gifts for, or create a new profile."}
        </p>

        {needsAuth ? (
          <div className="mt-6">
            <SignInPrompt
              title="Sign in to save this idea"
              body="Gift lists stay on your account, and you only see the people you saved. Search stays open without an account."
              nextPath={returnPath}
            />
            <button type="button" className="ghost-btn mt-4" onClick={onClose}>
              Cancel
            </button>
          </div>
        ) : (
        <form onSubmit={onSubmit} className="mt-6 space-y-4">
          {loading ? (
            <p className="text-sm text-mist">Loading your people…</p>
          ) : people.length > 0 ? (
            <label className="block">
              <span className="mb-1.5 block text-xs tracking-[0.12em] text-sage uppercase">
                Save to
              </span>
              <select
                className="field-input"
                value={personId}
                onChange={(event) => {
                  setPersonId(event.target.value);
                  setNewName("");
                }}
              >
                {people.map((person) => (
                  <option key={person.id} value={person.id}>
                    {person.name}
                    {person.relationship ? ` · ${person.relationship}` : ""}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <label className="block">
              <span className="mb-1.5 block text-xs tracking-[0.12em] text-sage uppercase">
                New person
              </span>
              <input
                className="field-input"
                value={newName}
                onChange={(event) => setNewName(event.target.value)}
                placeholder="e.g. Mom, Alex, coworker Sam"
                maxLength={80}
                autoFocus
              />
            </label>
          )}

          {people.length > 0 ? (
            <label className="block">
              <span className="mb-1.5 block text-xs tracking-[0.12em] text-sage uppercase">
                Or create someone new
              </span>
              <input
                className="field-input"
                value={newName}
                onChange={(event) => {
                  setNewName(event.target.value);
                  if (event.target.value.trim()) setPersonId("");
                }}
                placeholder="Optional — type a name to create"
                maxLength={80}
              />
            </label>
          ) : null}

          {error ? (
            <p className="text-sm text-[color:var(--danger)]" role="alert">
              {error}
            </p>
          ) : null}
          {message ? (
            <p className="text-sm text-mist" role="status">
              {message}
            </p>
          ) : null}

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" className="ghost-btn" onClick={onClose}>
              {message ? "Close" : "Cancel"}
            </button>
            {!message ? (
              <button type="submit" className="cta-btn h-11 rounded-xl px-5" disabled={saving}>
                {saving ? "Saving…" : "Save to list"}
              </button>
            ) : null}
          </div>
        </form>
        )}
      </div>
    </div>
  );
}
