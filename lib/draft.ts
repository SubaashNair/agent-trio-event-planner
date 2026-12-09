// Pure merge of an Intake draft into what is already typed in the form, and the plan request it yields.
import type { EventDraft } from "./schemas";

export interface PlanRequest {
  eventType: string;
  date: string;
  budget: number;
  currency: string;
  guests: number;
  notes: string;
}

/** A form value by field name: trimmed text, or null when blank or absent. */
export type Typed = (name: string) => string | null;

/** A new draft fills what it heard; anything it did not hear keeps what is already in the fields. */
export function mergeDraft(d: EventDraft, typed: Typed): EventDraft {
  return {
    eventType: d.eventType ?? typed("eventType"),
    date: d.date ?? typed("date"),
    budget: d.budget ?? (Number(typed("budget")) || null),
    currency: d.currency ?? typed("currency"),
    guests: d.guests ?? (Number(typed("guests")) || null),
    notes: d.notes ?? typed("notes"),
  };
}

/** The plan request for a complete draft, or null while a required field is missing. */
export function draftToRequest(d: EventDraft): PlanRequest | null {
  if (!(d.eventType && d.date && d.budget && d.guests)) return null;
  return {
    eventType: d.eventType,
    date: d.date,
    budget: d.budget,
    currency: d.currency ?? "MYR",
    guests: d.guests,
    notes: d.notes ?? "",
  };
}
