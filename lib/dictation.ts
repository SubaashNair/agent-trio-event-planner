// Pure helpers for the Describe box: dictation text joining, the spoken cutoff word, required fields.
import type { EventDraft } from "./schemas";

export const MAX_CHARS = 1500;
export const MIN_CHARS = 5;
export const REQUIRED = { eventType: "event type", date: "date", budget: "budget", guests: "guests" } as const;
export type RequiredField = keyof typeof REQUIRED;

// Saying this word at the end of a phrase stops dictation, fills the details and starts planning.
export const CUTOFF_WORD = "done";
export const CUTOFF = new RegExp(`\\b${CUTOFF_WORD}[.!?,]*\\s*$`, "i");

/** Appends b to a with single spaces, capped at MAX_CHARS. */
export const join = (a: string, b: string) => `${a} ${b}`.replace(/\s+/g, " ").trim().slice(0, MAX_CHARS);

/** The required fields a draft still lacks, in form order. */
export function missingFields(draft: EventDraft): RequiredField[] {
  return (Object.keys(REQUIRED) as RequiredField[]).filter((k) => draft[k] == null);
}
