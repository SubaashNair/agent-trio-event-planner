// Deterministic checks. Facts the models must not argue with.
// Only type imports here, so `node --test` can run this file directly.
import type { EventInput, Plan, Section } from "./schemas";
import { isRealIsoDate } from "./util.ts";

export type Failure = { section: Section; problem: string };
export type Checks = { ok: boolean; failures: Failure[]; warnings: string[] };

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const CONTINGENCY = /contingency/i;
const FOOD = /food|cater|meal|refreshment|snack/i;
const SUM_TOLERANCE = 1;
const CONTINGENCY_MIN = 0.05;
const CONTINGENCY_MAX = 0.1;
const FOOD_MIN = 0.15;
const FOOD_MAX = 0.6;

type Input = Pick<EventInput, "budget" | "date" | "guests" | "currency">;

const pct = (x: number) => `${Math.round(x * 100)}%`;

function checkBudget(plan: Plan, input: Input): Failure[] {
  const sum = plan.budget.reduce((a, l) => a + l.amount, 0);
  const failures: Failure[] = [];
  if (Math.abs(sum - input.budget) > SUM_TOLERANCE) {
    failures.push({ section: "budget", problem: `Budget lines sum to ${sum}, but the total is ${input.budget}.` });
  }
  if (plan.budget.some((l) => l.amount < 0)) {
    failures.push({ section: "budget", problem: "A budget line has a negative amount." });
  }
  const contingency = plan.budget.find((l) => CONTINGENCY.test(l.category));
  if (!contingency) {
    failures.push({ section: "budget", problem: "There is no Contingency line." });
  } else {
    const share = contingency.amount / input.budget;
    if (share < CONTINGENCY_MIN || share > CONTINGENCY_MAX) {
      failures.push({ section: "budget", problem: `Contingency is ${pct(share)} of the budget; it must be 5 to 10%.` });
    }
  }
  return failures;
}

function checkSchedule(plan: Plan): Failure[] {
  if (plan.schedule.length === 0) return [{ section: "schedule", problem: "The schedule is empty." }];
  const bad = plan.schedule.filter((s) => !HHMM.test(s.start) || !HHMM.test(s.end) || s.start >= s.end);
  const failures: Failure[] = bad.map((s) => ({
    section: "schedule",
    problem: `"${s.activity}" (${s.start} to ${s.end}) needs valid HH:MM times with start before end, on the same day.`,
  }));
  const badSet = new Set(bad);
  const sorted = [...plan.schedule].filter((s) => !badSet.has(s)).sort((a, b) => a.start.localeCompare(b.start));
  // Compare each slot with the latest-ending slot so far, so one long slot catches every slot inside it.
  let latest = sorted[0];
  for (const cur of sorted.slice(1)) {
    if (cur.start < latest.end) {
      failures.push({
        section: "schedule",
        problem: `"${latest.activity}" (ends ${latest.end}) overlaps "${cur.activity}" (starts ${cur.start}).`,
      });
    }
    if (cur.end > latest.end) latest = cur;
  }
  return failures;
}

function checkChecklist(plan: Plan, input: Input, today: string): Failure[] {
  if (plan.checklist.length === 0) return [{ section: "checklist", problem: "The checklist is empty." }];
  return plan.checklist
    .filter((c) => !isRealIsoDate(c.dueBy) || c.dueBy < today || c.dueBy > input.date)
    .map((c) => ({
      section: "checklist",
      problem: `"${c.task}" is due ${c.dueBy}; it must be a real YYYY-MM-DD date from ${today} to ${input.date}.`,
    }));
}

function warn(plan: Plan, input: Input): string[] {
  const raw = input.budget / input.guests;
  const perGuest = Number.isInteger(raw) ? String(raw) : raw.toFixed(2);
  const food = plan.budget.filter((l) => FOOD.test(l.category)).reduce((a, l) => a + l.amount, 0);
  const share = food / input.budget;
  const warnings = [`Total budget per guest: ${input.currency} ${perGuest}.`];
  if (food === 0) warnings.push("No food or catering line in the budget.");
  else if (share < FOOD_MIN || share > FOOD_MAX)
    warnings.push(`Food is ${pct(share)} of the budget (usual range 15 to 60%).`);
  return warnings;
}

/**
 * Deterministic plan checks: budget sum and contingency, schedule times and overlaps, checklist dates.
 * `failures` must be fixed; `warnings` (cost per guest, food share) are shown but never block.
 */
export function runChecks(plan: Plan, input: Input, today: string): Checks {
  const failures = [...checkBudget(plan, input), ...checkSchedule(plan), ...checkChecklist(plan, input, today)];
  return { ok: failures.length === 0, failures, warnings: warn(plan, input) };
}

/**
 * Make the budget sum to the total in code (arithmetic is not the model's job). Contingency
 * absorbs the drift but stays within 5 to 10%; anything beyond goes to the largest other line.
 * Returns a new plan; returns the input unchanged when it can't fix it (the checks then flag it).
 */
export function fixBudgetSum(plan: Plan, total: number): Plan {
  const lines = plan.budget;
  const diff = total - lines.reduce((a, l) => a + l.amount, 0);
  const ci = lines.findIndex((l) => CONTINGENCY.test(l.category));
  if (ci === -1) {
    if (diff <= 0) return plan; // can't fix by adding a line; the check will send it back
    return {
      ...plan,
      budget: [...lines, { category: "Contingency", amount: diff, note: "Added to balance the total." }],
    };
  }

  const wanted = lines[ci].amount + diff;
  const lo = Math.ceil(total * CONTINGENCY_MIN);
  const hi = Math.floor(total * CONTINGENCY_MAX);
  const contingency = lo <= hi ? Math.min(Math.max(wanted, lo), hi) : wanted;
  const rest = wanted - contingency;
  if (diff === 0 && rest === 0) return plan;

  const others = lines.map((l, i) => ({ l, i })).filter(({ i }) => i !== ci);
  const largest = others.reduce<{ l: Plan["budget"][number]; i: number } | undefined>(
    (best, x) => (!best || x.l.amount > best.l.amount ? x : best),
    undefined,
  );
  if (rest !== 0 && (!largest || largest.l.amount + rest < 0)) {
    return wanted >= 0 ? { ...plan, budget: lines.map((l, i) => (i === ci ? { ...l, amount: wanted } : l)) } : plan;
  }
  if (contingency < 0) return plan;
  return {
    ...plan,
    budget: lines.map((l, i) =>
      i === ci ? { ...l, amount: contingency } : largest && i === largest.i ? { ...l, amount: l.amount + rest } : l,
    ),
  };
}
