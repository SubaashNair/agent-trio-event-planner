"use client";

import { useState } from "react";
import type { Plan, Review, MastermindOut } from "@/lib/schemas";
import type { TrioResult } from "@/lib/trio";

// Budget segments cycle through the palette; the agent colours come first so the page stays one family.
const SEGMENT = ["bg-signal", "bg-mint", "bg-lilac", "bg-peach", "bg-sky", "bg-alarm/60"];
const money = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 2 });

interface StatsProps {
  result: TrioResult;
  rounds: number;
  currency: string;
  guests?: number;
}

/** The run at a glance, as one bordered strip. */
export function Stats({ result, rounds, currency, guests }: StatsProps) {
  const total = result.plan.budget.reduce((a, l) => a + l.amount, 0);
  const passed = result.review.verdict === "pass";
  const cells = [
    { label: "Verdict", value: passed ? "Passed review" : "Needs a look" },
    { label: "Review rounds", value: String(rounds) },
    { label: "Total budget", value: `${currency} ${money(total)}` },
    { label: "Per guest", value: guests ? `${currency} ${money(total / guests)}` : "–" },
  ];
  return (
    <dl className="grid grid-cols-2 border-2 border-ink bg-card sm:grid-cols-4">
      {cells.map((c, i) => (
        <div key={c.label} className={`p-4 ${i % 2 ? "border-l-2" : ""} ${i > 1 ? "border-t-2 sm:border-t-0" : ""} ${i === 2 ? "sm:border-l-2" : ""} border-ink ${i === 0 && passed ? "bg-mint" : i === 0 ? "bg-signal" : ""}`}>
          <dt className="text-sm">{c.label}</dt>
          <dd className="mt-1 font-mono text-lg font-bold">{c.value}</dd>
        </div>
      ))}
    </dl>
  );
}

interface PlanViewProps {
  plan: Plan;
  currency: string;
}

export function PlanView({ plan, currency }: PlanViewProps) {
  return (
    <div className="grid gap-6">
      <BudgetView plan={plan} currency={currency} />
      <div className="grid items-start gap-6 lg:grid-cols-[1.1fr_1fr]">
        <ScheduleView plan={plan} />
        <ChecklistView plan={plan} />
      </div>
    </div>
  );
}

function BudgetView({ plan, currency }: PlanViewProps) {
  const total = plan.budget.reduce((a, l) => a + l.amount, 0) || 1;
  return (
    <section className="panel p-5 sm:p-6" aria-labelledby="budget-title">
      <h3 id="budget-title" className="font-display text-2xl">Budget split</h3>
      {/* Decorative: the table below carries the same numbers for screen readers. */}
      <div className="mt-4 flex h-9 border-2 border-ink" aria-hidden>
        {plan.budget.map((b, i) => (
          <div
            key={i}
            className={`${SEGMENT[i % SEGMENT.length]} ${i ? "border-l-2 border-ink" : ""}`}
            style={{ width: `${(Math.max(b.amount, 0) / total) * 100}%` }}
            title={`${b.category}: ${currency} ${money(b.amount)}`}
          />
        ))}
      </div>
      <table className="mt-4 w-full text-[0.95rem]">
        <thead className="sr-only">
          <tr><th>Category</th><th>Amount ({currency})</th><th>Note</th></tr>
        </thead>
        <tbody>
          {plan.budget.map((b, i) => (
            <tr key={i} className="border-t border-ink/20 align-top">
              <td className="py-2 pr-3">
                <span className="flex items-center gap-2 font-semibold">
                  <span className={`size-3 shrink-0 border-[1.5px] border-ink ${SEGMENT[i % SEGMENT.length]}`} aria-hidden />
                  {b.category}
                </span>
              </td>
              <td className="py-2 pr-3 text-right font-mono whitespace-nowrap">{money(b.amount)}</td>
              <td className="py-2 text-sm">{b.note}</td>
            </tr>
          ))}
          <tr className="border-t-2 border-ink font-bold">
            <td className="py-2 pr-3">Total</td>
            <td className="py-2 pr-3 text-right font-mono whitespace-nowrap">{currency} {money(total)}</td>
            <td />
          </tr>
        </tbody>
      </table>
    </section>
  );
}

function ScheduleView({ plan }: { plan: Plan }) {
  return (
    <section className="panel p-5 sm:p-6" aria-labelledby="schedule-title">
      <h3 id="schedule-title" className="font-display text-2xl">Schedule</h3>
      <ol className="mt-4 grid">
        {plan.schedule.map((s, i) => (
          <li key={i} className="grid grid-cols-[6.5rem_1fr] gap-3 border-t border-ink/20 py-2.5 first:border-t-0">
            <span className="font-mono text-sm font-bold whitespace-nowrap">{s.start}–{s.end}</span>
            <span>
              {s.activity}
              {s.owner && <span className="block text-sm opacity-75">{s.owner}</span>}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Ticks are local to this page view: the checklist is for using, not just reading. */
function ChecklistView({ plan }: { plan: Plan }) {
  const [done, setDone] = useState<ReadonlySet<number>>(new Set());
  const toggle = (i: number) =>
    setDone((prev) => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });
  return (
    <section className="panel p-5 sm:p-6" aria-labelledby="checklist-title">
      <div className="flex items-baseline justify-between gap-3">
        <h3 id="checklist-title" className="font-display text-2xl">Checklist</h3>
        <span className="font-mono text-sm">{done.size}/{plan.checklist.length}</span>
      </div>
      <ul className="mt-4 grid">
        {plan.checklist.map((c, i) => (
          <li key={i} className="border-t border-ink/20 first:border-t-0">
            <label className="flex cursor-pointer gap-3 py-2.5">
              <input type="checkbox" checked={done.has(i)} onChange={() => toggle(i)} className="mt-1 size-4 shrink-0 accent-ink" />
              <span className={done.has(i) ? "line-through opacity-50" : ""}>
                {c.task}
                <span className="mt-0.5 block font-mono text-xs">
                  by {c.dueBy}{c.owner ? `, ${c.owner}` : ""}
                </span>
              </span>
            </label>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function StepsView({ steps }: { steps: MastermindOut }) {
  return (
    <div className="grid gap-2 text-sm">
      <p>{steps.summary}</p>
      {steps.assumptions.length > 0 && <p className="opacity-75">Assumed: {steps.assumptions.join("; ")}</p>}
      <ol className="grid list-decimal gap-1.5 pl-5">
        {steps.steps.map((s, idx) => (
          <li key={`${s.id}-${idx}`}>
            {s.task} <span className="opacity-75">({s.section}, {s.owner}). Done when {s.doneWhen}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

const SEVERITY = { high: "bg-alarm", medium: "bg-signal", low: "bg-card" } as const;

export function ReviewView({ review }: { review: Review }) {
  return (
    <div className="grid gap-2 text-sm">
      {review.issues.length === 0 && <p>No issues found.</p>}
      <ul className="grid gap-2">
        {review.issues.map((i, k) => (
          <li key={k} className="flex gap-2">
            <span className={`h-fit shrink-0 border-[1.5px] border-ink px-1.5 font-mono text-xs font-bold ${SEVERITY[i.severity]}`}>{i.severity}</span>
            <span>
              <strong>{i.section}:</strong> {i.problem} <span className="opacity-75">Fix: {i.fix}</span>
            </span>
          </li>
        ))}
      </ul>
      {review.risks.length > 0 && <p className="opacity-75">Risks: {review.risks.join("; ")}</p>}
    </div>
  );
}
