"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { EventDraft } from "@/lib/schemas";
import { mergeDraft, draftToRequest } from "@/lib/draft";
import { Describe } from "./describe";
import { PlanView, Stats } from "./plan-view";
import { AgentCards } from "./agents";
import { EventForm } from "./event-form";
import { Timeline } from "./timeline";
import { usePlanRun } from "./use-plan-run";
import { PlanActions } from "./plan-actions";

export default function Home() {
  const { events, error, running, stopped, result, progress, active, runPlan, stop, shown, setTicks, clearSaved } =
    usePlanRun();
  const [draft, setDraft] = useState<EventDraft>({}); // from Describe; the fields below stay editable
  const formRef = useRef<HTMLFormElement>(null);
  const planHeadingRef = useRef<HTMLHeadingElement>(null);

  /** A new draft fills what it heard; anything it did not hear keeps what is already in the fields. */
  function applyDraft(d: EventDraft, autoPlan: boolean): EventDraft {
    const f = new FormData(formRef.current ?? undefined);
    const typed = (name: string) => String(f.get(name) ?? "").trim() || null;
    const merged = mergeDraft(d, typed);
    setDraft(merged);
    // Said "done" and nothing is missing: go straight to planning.
    const req = autoPlan ? draftToRequest(merged) : null;
    if (req) void runPlan(req);
    return merged;
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    void runPlan({
      eventType: String(f.get("eventType")),
      date: String(f.get("date")),
      budget: Number(f.get("budget")),
      currency: String(f.get("currency") ?? "").trim() || "MYR",
      guests: Number(f.get("guests")),
      notes: String(f.get("notes") ?? ""),
    });
  }

  // After Stop, the Stop button disappears; once the form is enabled again, put focus on its submit button.
  const focusSubmit = useRef(false);
  const onStop = () => {
    focusSubmit.current = true;
    stop();
  };
  useEffect(() => {
    if (running || !focusSubmit.current) return;
    focusSubmit.current = false;
    formRef.current?.querySelector<HTMLButtonElement>('button[type="submit"]')?.focus();
  }, [running]);

  // When a run finishes, move focus to the plan so keyboard and screen reader users land on it.
  useEffect(() => {
    if (result) planHeadingRef.current?.focus();
  }, [result]);
  const view = shown?.result;

  // Per-guest cost is already in the Stats strip, so that warning is not repeated below it.
  const warnings = view?.warnings.filter((w) => !w.startsWith("Total budget per guest")) ?? [];

  return (
    <>
      {/* First focusable element: lets keyboard users jump past the header. Lives here, not in the
          layout, so it only renders where #main exists (not on the default 404 page). */}
      <a href="#main" className="print-hide skip-link sr-only focus:not-sr-only">
        Skip to main content
      </a>
      <header className="print-hide border-b-2 border-ink bg-card">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-3">
          <Link href="/" className="flex items-center gap-3 font-display text-lg leading-none">
            <span className="flex" aria-hidden="true">
              <span className="size-4 border-2 border-ink bg-signal" />
              <span className="-ml-1 mt-1 size-4 border-2 border-ink bg-mint" />
              <span className="-ml-1 mt-2 size-4 border-2 border-ink bg-lilac" />
            </span>
            Agent Trio
          </Link>
          <p className="hidden text-sm sm:block">Built for PromptWars x Syntax Squad</p>
        </div>
      </header>

      <main id="main" tabIndex={-1} className="mx-auto grid w-full max-w-6xl gap-12 px-5 py-10 sm:py-14">
        <section className="print-hide grid items-center gap-10 lg:grid-cols-[1.15fr_1fr]" aria-labelledby="hero-title">
          <div className="grid gap-5">
            <h1
              id="hero-title"
              className="font-display text-[2.6rem] leading-[1.02] tracking-[-0.03em] text-balance sm:text-6xl"
            >
              Three agents plan your event.
              <br />
              <span className="stripe">
                One tries to <span className="whitespace-nowrap">break it.</span>
              </span>
            </h1>
            <p className="max-w-[58ch] text-lg leading-relaxed">
              Say or type what you&apos;re planning. You get a schedule, a budget split and a checklist that has already
              survived a round of hard questions.
            </p>
          </div>
          <AgentCards active={active} />
        </section>

        <div className="print-hide grid gap-6 lg:grid-cols-2">
          <section className="panel grid content-start gap-4 p-5 sm:p-6" aria-labelledby="describe-title">
            <h2 id="describe-title" className="font-display text-2xl">
              1. Describe it
            </h2>
            <Describe disabled={running} onDraft={applyDraft} />
          </section>

          <EventForm
            formRef={formRef}
            draft={draft}
            running={running}
            active={active}
            onSubmit={onSubmit}
            onStop={onStop}
          />
        </div>

        <p
          role="status"
          aria-live="polite"
          className={stopped && !running ? "border-2 border-ink bg-card p-4 font-medium" : "sr-only"}
        >
          {stopped && !running ? "Stopped. Change the details or plan again when ready." : progress}
        </p>

        {error && (
          <p
            role="alert"
            className="whitespace-pre-line border-2 border-ink bg-alarm/25 p-4 font-medium shadow-[4px_4px_0_var(--color-ink)]"
          >
            {error}
          </p>
        )}

        {shown && view && (
          <section className="grid gap-6" aria-labelledby="plan-title" aria-busy={running}>
            <h2 id="plan-title" ref={planHeadingRef} tabIndex={-1} className="font-display text-4xl tracking-[-0.02em]">
              Your plan
            </h2>
            <PlanActions plan={view.plan} request={shown.request} onClear={clearSaved} />
            <Stats result={view} rounds={shown.rounds} currency={shown.currency} guests={shown.request.guests} />
            {view.review.verdict === "revise" && (
              <p className="border-2 border-ink bg-signal/40 p-4">
                Some issues are still open
                {view.stoppedEarly
                  ? ", because the run stopped early to stay within the time limit"
                  : " after the last review round"}
                . They&apos;re listed under &quot;How the agents worked&quot; below.
              </p>
            )}
            {view.review.risks.length > 0 && (
              <div className="border-2 border-ink bg-alarm/20 p-4" role="region" aria-labelledby="risks-title">
                <h3 id="risks-title" className="font-bold">
                  Risks to keep an eye on
                </h3>
                <ul className="mt-2 list-disc space-y-1 pl-5">
                  {view.review.risks.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </div>
            )}
            {warnings.length > 0 && (
              <div role="region" aria-labelledby="warnings-title">
                <h3 id="warnings-title" className="font-bold">
                  Warnings
                </h3>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
                  {warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              </div>
            )}
            <PlanView plan={view.plan} currency={shown.currency} ticks={shown.ticks} onTicks={setTicks} />
          </section>
        )}

        {(running || events.some((e) => e.type !== "status")) && events.length > 0 && (
          <div className="print-hide">
            <Timeline events={events} running={running} active={active} />
          </div>
        )}
      </main>

      <footer className="print-hide border-t-2 border-ink bg-card">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-5 py-4 text-sm">
          <p>Agent Trio: Mastermind, Workhorse and Devil&apos;s Advocate.</p>
          <p>Plans are drafts. Check prices and bookings before you commit.</p>
        </div>
      </footer>
    </>
  );
}
