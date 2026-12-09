"use client";

import { useSyncExternalStore, type FormEvent, type RefObject } from "react";
import type { EventDraft } from "@/lib/schemas";
import type { AgentId } from "./agents";
import { AGENTS } from "./agents";
import { noSubscribe } from "./client-only";

// Today's date, read on the client only: "" during prerender, the real date after hydration.
const todayLocal = () => new Date().toLocaleDateString("en-CA");
const useToday = () => useSyncExternalStore(noSubscribe, todayLocal, () => "");

/** Visual required marker; the input's native required attribute is what assistive tech reads. */
const Req = () => (
  <span aria-hidden="true" className="ml-0.5">
    *
  </span>
);

interface EventFormProps {
  formRef: RefObject<HTMLFormElement | null>;
  draft: EventDraft;
  running: boolean;
  active?: AgentId;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
  onStop: () => void;
}

/** Step 2: the editable event details. */
export function EventForm({ formRef, draft, running, active, onSubmit, onStop }: EventFormProps) {
  const today = useToday();
  return (
    // Remount on a new draft so its values become the fields' defaults.
    <form
      ref={formRef}
      key={JSON.stringify(draft)}
      onSubmit={onSubmit}
      aria-labelledby="details-title"
      className="panel grid content-start gap-4 p-5 sm:grid-cols-2 sm:p-6"
    >
      <h2 id="details-title" className="font-display text-2xl sm:col-span-2">
        2. Check the details
      </h2>
      <p className="text-sm sm:col-span-2">
        All fields are required unless marked optional. <span aria-hidden="true">Required fields have a *.</span>
      </p>
      <label htmlFor="eventType" className="grid gap-1.5">
        <span className="label">
          Event type
          <Req />
        </span>
        <input
          id="eventType"
          name="eventType"
          defaultValue={draft.eventType ?? ""}
          required
          minLength={2}
          maxLength={60}
          placeholder="College fest"
          className="field"
        />
      </label>
      <label htmlFor="date" className="grid gap-1.5">
        <span className="label">
          Date
          <Req />
        </span>
        <input
          id="date"
          name="date"
          type="date"
          defaultValue={draft.date ?? ""}
          required
          min={today || undefined}
          className="field"
        />
      </label>
      <label htmlFor="budget" className="grid gap-1.5">
        <span className="label">
          Budget
          <Req />
        </span>
        <input
          id="budget"
          name="budget"
          inputMode="numeric"
          type="number"
          defaultValue={draft.budget ?? ""}
          required
          min={1}
          max={10_000_000}
          step={1}
          className="field font-mono"
        />
      </label>
      <div className="grid gap-1.5">
        <label htmlFor="currency" className="label">
          Currency <span className="font-normal">(optional)</span>
        </label>
        <input
          id="currency"
          name="currency"
          defaultValue={draft.currency ?? "MYR"}
          maxLength={3}
          pattern="[A-Za-z]{3}"
          title="Three-letter currency code, such as MYR or USD"
          aria-describedby="currency-hint"
          autoComplete="off"
          className="field font-mono uppercase"
        />
        <span id="currency-hint" className="text-sm">
          3-letter ISO code, such as MYR or USD.
        </span>
      </div>
      <label htmlFor="guests" className="grid gap-1.5">
        <span className="label">
          Guests
          <Req />
        </span>
        <input
          id="guests"
          name="guests"
          inputMode="numeric"
          type="number"
          defaultValue={draft.guests ?? ""}
          required
          min={1}
          max={100_000}
          step={1}
          className="field font-mono"
        />
      </label>
      <label htmlFor="notes" className="grid gap-1.5 sm:col-span-2">
        <span className="label">
          Notes <span className="font-normal">(optional)</span>
        </span>
        <textarea
          id="notes"
          name="notes"
          defaultValue={draft.notes ?? ""}
          maxLength={500}
          rows={2}
          placeholder="Venue, start time, theme, dietary needs"
          className="field"
        />
      </label>
      <div className="flex flex-wrap gap-3 sm:col-span-2">
        <button type="submit" disabled={running} aria-busy={running} className="btn btn-primary grow text-lg">
          {running ? (active ? `${AGENTS[active].name} is working…` : "Starting the agents…") : "Plan my event"}
        </button>
        {running && (
          <button type="button" onClick={onStop} className="btn bg-alarm text-lg">
            Stop
          </button>
        )}
      </div>
    </form>
  );
}
