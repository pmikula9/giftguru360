"use client";

import { FormEvent, useId } from "react";
import type { PersonFormValues } from "@/lib/profile-types";

type Props = {
  values: PersonFormValues;
  onChange: (next: PersonFormValues) => void;
  onSubmit: () => void;
  onCancel?: () => void;
  submitLabel: string;
  busy?: boolean;
};

export function PersonForm({
  values,
  onChange,
  onSubmit,
  onCancel,
  submitLabel,
  busy,
}: Props) {
  const nameId = useId();
  const relationshipId = useId();
  const occasionsId = useId();
  const interestsId = useId();
  const notesId = useId();

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    onSubmit();
  }

  return (
    <form onSubmit={handleSubmit} className="search-shell space-y-4 rounded-[1.4rem] p-4 sm:p-5">
      <label className="block" htmlFor={nameId}>
        <span className="mb-1.5 block text-xs tracking-[0.12em] text-sage uppercase">
          Name
        </span>
        <input
          id={nameId}
          className="field-input"
          required
          maxLength={80}
          value={values.name}
          onChange={(event) => onChange({ ...values, name: event.target.value })}
          placeholder="Who is this for?"
        />
      </label>
      <label className="block" htmlFor={relationshipId}>
        <span className="mb-1.5 block text-xs tracking-[0.12em] text-sage uppercase">
          Relationship
        </span>
        <input
          id={relationshipId}
          className="field-input"
          maxLength={80}
          value={values.relationship}
          onChange={(event) =>
            onChange({ ...values, relationship: event.target.value })
          }
          placeholder="Partner, parent, friend…"
        />
      </label>
      <label className="block" htmlFor={occasionsId}>
        <span className="mb-1.5 block text-xs tracking-[0.12em] text-sage uppercase">
          Occasions
        </span>
        <input
          id={occasionsId}
          className="field-input"
          maxLength={400}
          value={values.occasions}
          onChange={(event) =>
            onChange({ ...values, occasions: event.target.value })
          }
          placeholder="Birthday, Christmas, anniversary…"
        />
      </label>
      <label className="block" htmlFor={interestsId}>
        <span className="mb-1.5 block text-xs tracking-[0.12em] text-sage uppercase">
          Interests
        </span>
        <input
          id={interestsId}
          className="field-input"
          maxLength={800}
          value={values.interests}
          onChange={(event) =>
            onChange({ ...values, interests: event.target.value })
          }
          placeholder="What they love"
        />
      </label>
      <label className="block" htmlFor={notesId}>
        <span className="mb-1.5 block text-xs tracking-[0.12em] text-sage uppercase">
          Notes
        </span>
        <textarea
          id={notesId}
          className="field-input min-h-[6rem] resize-y"
          maxLength={2000}
          value={values.notes}
          onChange={(event) => onChange({ ...values, notes: event.target.value })}
          placeholder="Sizes, preferences, things to avoid…"
        />
      </label>
      <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
        {onCancel ? (
          <button type="button" className="ghost-btn" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
        ) : null}
        <button type="submit" className="cta-btn h-11 rounded-xl px-6" disabled={busy}>
          {busy ? "Saving…" : submitLabel}
        </button>
      </div>
    </form>
  );
}
