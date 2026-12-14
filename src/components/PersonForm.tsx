"use client";

import { FormEvent, useId, useState, type ReactNode } from "react";
import {
  BUDGET_RANGE_OPTIONS,
  hasExtraPersonDetails,
  type PersonFormValues,
} from "@/lib/profile-types";

type Props = {
  values: PersonFormValues;
  onChange: (next: PersonFormValues) => void;
  onSubmit: () => void;
  onCancel?: () => void;
  submitLabel: string;
  busy?: boolean;
};

const CUSTOM_BUDGET = "__custom__";

function FieldLabel({
  htmlFor,
  children,
  hint,
}: {
  htmlFor: string;
  children: ReactNode;
  hint?: string;
}) {
  return (
    <span className="mb-1.5 block">
      <label
        htmlFor={htmlFor}
        className="block text-xs tracking-[0.12em] text-sage uppercase"
      >
        {children}
      </label>
      {hint ? (
        <span className="mt-0.5 block text-[0.8rem] font-normal normal-case tracking-normal text-mist">
          {hint}
        </span>
      ) : null}
    </span>
  );
}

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
  const birthdayId = useId();
  const budgetId = useId();
  const customBudgetId = useId();
  const interestsId = useId();
  const occasionsId = useId();
  const hobbiesId = useId();
  const dislikesId = useId();
  const sizesId = useId();
  const notesId = useId();
  const [showMore, setShowMore] = useState(() => hasExtraPersonDetails(values));
  const budgetInList = BUDGET_RANGE_OPTIONS.some(
    (opt) => opt.value === values.budgetRange,
  );
  const [customBudget, setCustomBudget] = useState(
    () => !budgetInList && Boolean(values.budgetRange.trim()),
  );

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    onSubmit();
  }

  const set = (patch: Partial<PersonFormValues>) =>
    onChange({ ...values, ...patch });

  const selectValue = customBudget
    ? CUSTOM_BUDGET
    : budgetInList
      ? values.budgetRange
      : "";

  return (
    <form onSubmit={handleSubmit} className="search-shell space-y-4 rounded-[1.4rem] p-4 sm:p-5">
      <p className="text-sm leading-relaxed text-text-muted">
        A few specifics make Find gifts much sharper — birthday, budget, and what
        they love or hate.
      </p>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="block">
          <FieldLabel htmlFor={nameId}>Name</FieldLabel>
          <input
            id={nameId}
            className="field-input"
            required
            maxLength={80}
            value={values.name}
            onChange={(event) => set({ name: event.target.value })}
            placeholder="Who is this for?"
            autoComplete="off"
          />
        </div>
        <div className="block">
          <FieldLabel htmlFor={relationshipId} hint="Partner, parent, coworker…">
            Relationship
          </FieldLabel>
          <input
            id={relationshipId}
            className="field-input"
            maxLength={80}
            value={values.relationship}
            onChange={(event) => set({ relationship: event.target.value })}
            placeholder="e.g. sister, best friend, boss"
            autoComplete="off"
          />
        </div>
        <div className="block">
          <FieldLabel
            htmlFor={birthdayId}
            hint="Month and day are enough for gift timing."
          >
            Birthday
          </FieldLabel>
          <input
            id={birthdayId}
            className="field-input"
            maxLength={120}
            value={values.birthday}
            onChange={(event) => set({ birthday: event.target.value })}
            placeholder="e.g. March 15"
            autoComplete="off"
          />
        </div>
        <div className="block">
          <FieldLabel
            htmlFor={budgetId}
            hint="Typical spend for gifts to them."
          >
            Price range
          </FieldLabel>
          <select
            id={budgetId}
            className="field-input"
            value={selectValue}
            onChange={(event) => {
              const next = event.target.value;
              if (next === CUSTOM_BUDGET) {
                setCustomBudget(true);
                if (budgetInList) set({ budgetRange: "" });
                return;
              }
              setCustomBudget(false);
              set({ budgetRange: next });
            }}
          >
            {BUDGET_RANGE_OPTIONS.map((opt) => (
              <option key={opt.value || "unset"} value={opt.value}>
                {opt.label}
              </option>
            ))}
            <option value={CUSTOM_BUDGET}>Custom…</option>
          </select>
          {customBudget ? (
            <input
              id={customBudgetId}
              className="field-input mt-2"
              maxLength={80}
              value={values.budgetRange}
              onChange={(event) => set({ budgetRange: event.target.value })}
              placeholder="e.g. under $120 or $80–$200"
              aria-label="Custom price range"
              autoComplete="off"
            />
          ) : null}
        </div>
      </div>

      <div className="block">
        <FieldLabel
          htmlFor={interestsId}
          hint="Brands, materials, foods, shows — anything you’d gift around."
        >
          Likes
        </FieldLabel>
        <input
          id={interestsId}
          className="field-input"
          maxLength={800}
          value={values.interests}
          onChange={(event) => set({ interests: event.target.value })}
          placeholder="e.g. cashmere, Japan travel, espresso, board games"
          autoComplete="off"
        />
      </div>

      <div>
        <button
          type="button"
          className="ghost-btn h-10 px-3 text-sm"
          aria-expanded={showMore}
          onClick={() => setShowMore((open) => !open)}
        >
          {showMore ? "Hide extra details" : "Add more gift details"}
        </button>
        <p className="mt-1.5 text-[0.8rem] text-mist">
          Hobbies, sizes, dislikes, and other dates — optional but helpful.
        </p>
      </div>

      {showMore ? (
        <div className="space-y-4 border-t border-white/10 pt-4">
          <div className="block">
            <FieldLabel
              htmlFor={occasionsId}
              hint="Beyond birthday — holidays you shop for them."
            >
              Other occasions
            </FieldLabel>
            <input
              id={occasionsId}
              className="field-input"
              maxLength={400}
              value={values.occasions}
              onChange={(event) => set({ occasions: event.target.value })}
              placeholder="e.g. Christmas, anniversary, housewarming"
              autoComplete="off"
            />
          </div>
          <div className="block">
            <FieldLabel htmlFor={hobbiesId}>Hobbies &amp; pastimes</FieldLabel>
            <input
              id={hobbiesId}
              className="field-input"
              maxLength={800}
              value={values.hobbies}
              onChange={(event) => set({ hobbies: event.target.value })}
              placeholder="e.g. pottery, trail running, cooking Sunday dinners"
              autoComplete="off"
            />
          </div>
          <div className="block">
            <FieldLabel
              htmlFor={dislikesId}
              hint="Things to skip so ideas stay useful."
            >
              Dislikes &amp; avoid
            </FieldLabel>
            <input
              id={dislikesId}
              className="field-input"
              maxLength={800}
              value={values.dislikes}
              onChange={(event) => set({ dislikes: event.target.value })}
              placeholder="e.g. perfume, novelty mugs, kitchen gadgets"
              autoComplete="off"
            />
          </div>
          <div className="block">
            <FieldLabel
              htmlFor={sizesId}
              hint="Clothing, shoes, ring — whatever you buy."
            >
              Sizes
            </FieldLabel>
            <input
              id={sizesId}
              className="field-input"
              maxLength={400}
              value={values.sizes}
              onChange={(event) => set({ sizes: event.target.value })}
              placeholder="e.g. shirt M, shoe 9.5, ring 7"
              autoComplete="off"
            />
          </div>
          <div className="block">
            <FieldLabel htmlFor={notesId}>Extra notes</FieldLabel>
            <textarea
              id={notesId}
              className="field-input min-h-[5rem] resize-y"
              maxLength={2000}
              value={values.notes}
              onChange={(event) => set({ notes: event.target.value })}
              placeholder="Allergies, style (practical vs special), recent gifts to avoid repeating…"
            />
          </div>
        </div>
      ) : null}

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
