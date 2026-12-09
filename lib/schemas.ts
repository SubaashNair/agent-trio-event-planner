import { z } from "zod";
import { isRealIsoDate } from "./util.ts";

const Section = z.enum(["schedule", "budget", "checklist"]);
export type Section = z.infer<typeof Section>;

const IsoDate = z.string().refine(isRealIsoDate, "Use a real date in YYYY-MM-DD form");

export const EventInput = z.object({
  eventType: z.string().trim().min(2).max(60),
  date: IsoDate,
  budget: z.number().int().positive().max(10_000_000),
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/)
    .default("MYR"),
  guests: z.number().int().positive().max(100_000),
  notes: z.string().trim().max(500).default(""),
});
export type EventInput = z.infer<typeof EventInput>;

/** What Intake pulled from a spoken or typed description. null = not said, or not usable. */
// Each field falls back to null on its own, so one bad value does not cost a repair call.
export const EventDraft = z.object({
  eventType: z.string().trim().min(2).max(60).nullish().catch(null),
  date: IsoDate.nullish().catch(null),
  budget: z.coerce.number().int().positive().max(10_000_000).nullish().catch(null), // "5000" is fine
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/)
    .nullish()
    .catch(null),
  guests: z.coerce.number().int().positive().max(100_000).nullish().catch(null),
  notes: z
    .string()
    .transform((n) => n.trim().slice(0, 500))
    .nullish()
    .catch(null),
});
export type EventDraft = z.infer<typeof EventDraft>;

// Generous caps on model output, so a runaway reply cannot bloat the stream or the page.
const Long = z.string().max(2000);
const Short = z.string().max(300);
const MAX_ITEMS = 50;

const Step = z.object({
  id: Short,
  section: Section,
  task: Long,
  owner: Short,
  doneWhen: Long,
});

export const MastermindOut = z.object({
  summary: Long,
  assumptions: z.array(Long).max(MAX_ITEMS),
  steps: z
    .array(Step)
    .min(4)
    .max(MAX_ITEMS)
    .transform((s) => s.slice(0, 8)),
});
export type MastermindOut = z.infer<typeof MastermindOut>;

export const Plan = z.object({
  schedule: z
    .array(
      z.object({
        start: Short,
        end: Short,
        activity: Long,
        owner: Short.nullish(), // models often send null for optional keys
      }),
    )
    .max(MAX_ITEMS),
  budget: z
    .array(
      z.object({
        category: Short,
        amount: z.number().int(),
        note: Long,
      }),
    )
    .max(MAX_ITEMS),
  checklist: z
    .array(
      z.object({
        task: Long,
        dueBy: Short,
        owner: Short.nullish(), // models often send null for optional keys
      }),
    )
    .max(MAX_ITEMS),
});
export type Plan = z.infer<typeof Plan>;

const Issue = z.object({
  severity: z.enum(["high", "medium", "low"]),
  section: Section,
  problem: Long,
  fix: Long,
});
export type Issue = z.infer<typeof Issue>;

export const Review = z.object({
  verdict: z.enum(["pass", "revise"]),
  issues: z.array(Issue).max(MAX_ITEMS),
  risks: z.array(Long).max(MAX_ITEMS),
});
export type Review = z.infer<typeof Review>;
