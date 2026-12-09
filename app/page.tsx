"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import type { TrioEvent } from "@/lib/trio";
import type { EventDraft } from "@/lib/schemas";
import { Describe } from "./describe";
import { PlanView, StepsView, ReviewView, Stats } from "./plan-view";
import { AgentCards, AgentChip, AGENTS } from "./agents";

// Today's date, read on the client only: "" during prerender, the real date after hydration.
const noSubscribe = () => () => {};
const todayLocal = () => new Date().toLocaleDateString("en-CA");
const useToday = () => useSyncExternalStore(noSubscribe, todayLocal, () => "");

/** Reads NDJSON events. Returns true only if the run ended with a "done" or "error" event. */
async function readStream(res: Response, onEvent: (e: TrioEvent) => void): Promise<boolean> {
  if (!res.body) throw new Error("Empty response stream.");
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  let finished = false;
  const handle = (line: string) => {
    const ev = JSON.parse(line) as TrioEvent;
    if (ev.type === "done" || ev.type === "error") finished = true;
    onEvent(ev);
  };
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    lines.filter(Boolean).forEach(handle);
  }
  if (buffer.trim()) handle(buffer.trim()); // last line without a trailing newline
  return finished;
}

interface PlanRequest {
  eventType: string;
  date: string;
  budget: number;
  currency: string;
  guests: number;
  notes: string;
}

export default function Home() {
  const [events, setEvents] = useState<TrioEvent[]>([]);
  const [error, setError] = useState("");
  const [running, setRunning] = useState(false);
  const [currency, setCurrency] = useState("MYR");
  const [request, setRequest] = useState<PlanRequest | null>(null); // the last run's inputs, for the results strip
  const [draft, setDraft] = useState<EventDraft>({}); // from Describe; the fields below stay editable
  const today = useToday();
  const formRef = useRef<HTMLFormElement>(null);
  const planHeadingRef = useRef<HTMLHeadingElement>(null);
  const busy = useRef(false); // a ref, not state: the dictation handler calls runPlan from an older render

  /** A new draft fills what it heard; anything it did not hear keeps what is already in the fields. */
  function applyDraft(d: EventDraft, autoPlan: boolean): EventDraft {
    const f = new FormData(formRef.current ?? undefined);
    const typed = (name: string) => String(f.get(name) ?? "").trim() || null;
    const merged: EventDraft = {
      eventType: d.eventType ?? typed("eventType"),
      date: d.date ?? typed("date"),
      budget: d.budget ?? (Number(typed("budget")) || null),
      currency: d.currency ?? typed("currency"),
      guests: d.guests ?? (Number(typed("guests")) || null),
      notes: d.notes ?? typed("notes"),
    };
    setDraft(merged);
    // Said "done" and nothing is missing: go straight to planning.
    if (autoPlan && merged.eventType && merged.date && merged.budget && merged.guests) {
      void runPlan({
        eventType: merged.eventType,
        date: merged.date,
        budget: merged.budget,
        currency: merged.currency ?? "MYR",
        guests: merged.guests,
        notes: merged.notes ?? "",
      });
    }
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

  async function runPlan(body: PlanRequest) {
    if (busy.current) return;
    busy.current = true;
    setCurrency(body.currency.toUpperCase());
    setRequest(body);
    setEvents([]);
    setError("");
    setRunning(true);
    try {
      const res = await fetch("/api/plan", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const j: unknown = await res.json().catch(() => null);
        const msg = (j as { error?: unknown } | null)?.error;
        setError(typeof msg === "string" && msg ? msg : `Request failed (${res.status}).`);
        return;
      }
      const finished = await readStream(res, (ev) => (ev.type === "error" ? setError(ev.error) : setEvents((prev) => [...prev, ev])));
      if (!finished) setError("The request ended before the plan finished. Please try again.");
    } catch {
      setError("Connection lost. Please try again.");
    } finally {
      busy.current = false;
      setRunning(false);
    }
  }

  const done = events.find((e) => e.type === "done");
  const lastStatus = [...events].reverse().find((e) => e.type === "status");
  const doneResult = done?.type === "done" ? done.result : undefined;

  // When a run finishes, move focus to the plan so keyboard and screen reader users land on it.
  useEffect(() => {
    if (doneResult) planHeadingRef.current?.focus();
  }, [doneResult]);

  const active = running && lastStatus?.type === "status" ? lastStatus.agent : undefined;
  const rounds = events.filter((e) => e.type === "review").length;
  // One short line for screen readers; the growing timeline itself is not a live region.
  const progress = active ? `${AGENTS[active].name} is working.` : done ? "Your plan is ready." : running ? "Starting the agents." : "";

  return (
    <>
      {/* First focusable element: lets keyboard users jump past the header. Lives here, not in the
          layout, so it only renders where #main exists (not on the default 404 page). */}
      <a href="#main" className="skip-link sr-only focus:not-sr-only">
        Skip to main content
      </a>
      <header className="border-b-2 border-ink bg-card">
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
        <section className="grid items-center gap-10 lg:grid-cols-[1.15fr_1fr]" aria-labelledby="hero-title">
          <div className="grid gap-5">
            <h1 id="hero-title" className="font-display text-[2.6rem] leading-[1.02] tracking-[-0.03em] text-balance sm:text-6xl">
              Three agents plan your event.
              <br />
              <span className="stripe">One tries to <span className="whitespace-nowrap">break it.</span></span>
            </h1>
            <p className="max-w-[58ch] text-lg leading-relaxed">
              Say or type what you&apos;re planning. You get a schedule, a budget split and a checklist that has
              already survived a round of hard questions.
            </p>
          </div>
          <AgentCards active={active} />
        </section>

        <div className="grid gap-6 lg:grid-cols-2">
          <section className="panel grid content-start gap-4 p-5 sm:p-6" aria-labelledby="describe-title">
            <h2 id="describe-title" className="font-display text-2xl">1. Describe it</h2>
            <Describe disabled={running} onDraft={applyDraft} />
          </section>

          {/* Remount on a new draft so its values become the fields' defaults. */}
          <form ref={formRef} key={JSON.stringify(draft)} onSubmit={onSubmit} aria-labelledby="details-title" className="panel grid content-start gap-4 p-5 sm:grid-cols-2 sm:p-6">
            <h2 id="details-title" className="font-display text-2xl sm:col-span-2">2. Check the details</h2>
            <label htmlFor="eventType" className="grid gap-1.5"><span className="label">Event type</span><input id="eventType" name="eventType" defaultValue={draft.eventType ?? ""} required minLength={2} maxLength={60} placeholder="College fest" className="field" /></label>
            <label htmlFor="date" className="grid gap-1.5"><span className="label">Date</span><input id="date" name="date" type="date" defaultValue={draft.date ?? ""} required min={today || undefined} className="field" /></label>
            <label htmlFor="budget" className="grid gap-1.5"><span className="label">Budget</span><input id="budget" name="budget" inputMode="numeric" type="number" defaultValue={draft.budget ?? ""} required min={1} max={10_000_000} step={1} className="field font-mono" /></label>
            <div className="grid gap-1.5">
              <label htmlFor="currency" className="label">Currency</label>
              <input id="currency" name="currency" defaultValue={draft.currency ?? "MYR"} maxLength={3} pattern="[A-Za-z]{3}" title="Three-letter currency code, such as MYR or USD" aria-describedby="currency-hint" autoComplete="off" className="field font-mono uppercase" />
              <span id="currency-hint" className="text-sm">3-letter ISO code, such as MYR or USD.</span>
            </div>
            <label htmlFor="guests" className="grid gap-1.5"><span className="label">Guests</span><input id="guests" name="guests" inputMode="numeric" type="number" defaultValue={draft.guests ?? ""} required min={1} max={100_000} step={1} className="field font-mono" /></label>
            <label htmlFor="notes" className="grid gap-1.5 sm:col-span-2"><span className="label">Notes <span className="font-normal">(optional)</span></span><textarea id="notes" name="notes" defaultValue={draft.notes ?? ""} maxLength={500} rows={2} placeholder="Venue, start time, theme, dietary needs" className="field" /></label>
            <button type="submit" disabled={running} aria-busy={running} className="btn btn-primary sm:col-span-2 text-lg">
              {running ? (active ? `${AGENTS[active].name} is working…` : "Starting the agents…") : "Plan my event"}
            </button>
          </form>
        </div>

        <p role="status" aria-live="polite" className="sr-only">{progress}</p>

        {error && (
          <p role="alert" className="border-2 border-ink bg-alarm/25 p-4 font-medium shadow-[4px_4px_0_var(--color-ink)]">
            {error}
          </p>
        )}

        {done?.type === "done" && (
          <section className="grid gap-6" aria-labelledby="plan-title" aria-busy={running}>
            <h2 id="plan-title" ref={planHeadingRef} tabIndex={-1} className="font-display text-4xl tracking-[-0.02em]">Your plan</h2>
            <Stats result={done.result} rounds={rounds} currency={currency} guests={request?.guests} />
            {done.result.review.verdict === "revise" && (
              <p className="border-2 border-ink bg-signal/40 p-4">
                Some issues are still open{done.result.stoppedEarly ? ", because the run stopped early to stay within the time limit" : " after the last review round"}. They&apos;re listed under &quot;How the agents worked&quot; below.
              </p>
            )}
            {done.result.review.risks.length > 0 && (
              <div className="border-2 border-ink bg-alarm/20 p-4" role="region" aria-labelledby="risks-title">
                <h3 id="risks-title" className="font-bold">Risks to keep an eye on</h3>
                <ul className="mt-2 list-disc space-y-1 pl-5">{done.result.review.risks.map((r, i) => <li key={i}>{r}</li>)}</ul>
              </div>
            )}
            {/* Per-guest cost is already in the strip above. */}
            {done.result.warnings.filter((w) => !w.startsWith("Total budget per guest")).length > 0 && (
              <ul className="list-disc space-y-1 pl-5 text-sm">
                {done.result.warnings.filter((w) => !w.startsWith("Total budget per guest")).map((w) => <li key={w}>{w}</li>)}
              </ul>
            )}
            <PlanView plan={done.result.plan} currency={currency} />
          </section>
        )}

        {(running || events.some((e) => e.type !== "status")) && events.length > 0 && (
          // The plan is the output; the agents' back-and-forth stays one click away.
          // The heading sits outside <summary>, which some screen readers flatten to plain text.
          <section aria-labelledby="timeline-title" aria-busy={running} className="panel p-5 sm:p-6">
          <h2 id="timeline-title" className="font-display text-2xl">How the agents worked</h2>
          <details className="mt-3" open={running || undefined}>
            <summary className="cursor-pointer font-medium underline underline-offset-4">Show or hide the agent steps</summary>
            <ol className="mt-5 grid gap-5 border-l-2 border-ink pl-5" aria-label="Agent timeline">
              {events.map((ev, i) => {
                if (ev.type === "steps") return (
                  <li key={i} className="grid gap-2"><p className="flex items-center gap-2"><AgentChip id="mastermind" /> split the work into steps</p><StepsView steps={ev.steps} /></li>
                );
                if (ev.type === "plan") return (
                  <li key={i}><p className="flex items-center gap-2"><AgentChip id="workhorse" /> built plan version {ev.round + 1}</p></li>
                );
                if (ev.type === "review") return (
                  <li key={i} className="grid gap-2">
                    <p className="flex flex-wrap items-center gap-2">
                      <AgentChip id="devils-advocate" /> round {ev.round + 1}:{" "}
                      <strong>{ev.review.verdict === "pass" ? "passed" : "sent it back"}</strong>
                    </p>
                    <ReviewView review={ev.review} />
                  </li>
                );
                return null;
              })}
              {active && (
                <li className="motion-safe:animate-pulse"><p className="flex items-center gap-2"><AgentChip id={active} /> is working…</p></li>
              )}
            </ol>
          </details>
          </section>
        )}
      </main>

      <footer className="border-t-2 border-ink bg-card">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-5 py-4 text-sm">
          <p>Agent Trio: Mastermind, Workhorse and Devil&apos;s Advocate.</p>
          <p>Plans are drafts. Check prices and bookings before you commit.</p>
        </div>
      </footer>
    </>
  );
}
