import type { TrioEvent } from "@/lib/trio";
import { StepsView, ReviewView } from "./plan-view";
import { AgentChip, type AgentId } from "./agents";

interface TimelineProps {
  events: TrioEvent[];
  running: boolean;
  active?: AgentId;
}

/** The plan is the output; the agents' back-and-forth stays one click away. */
export function Timeline({ events, running, active }: TimelineProps) {
  return (
    // The heading sits outside <summary>, which some screen readers flatten to plain text.
    <section aria-labelledby="timeline-title" aria-busy={running} className="panel p-5 sm:p-6">
      <h2 id="timeline-title" className="font-display text-2xl">
        How the agents worked
      </h2>
      <details className="mt-3" open={running || undefined}>
        <summary className="cursor-pointer font-medium underline underline-offset-4">
          Show or hide the agent steps
        </summary>
        <ol className="mt-5 grid gap-5 border-l-2 border-ink pl-5" aria-label="Agent timeline">
          {events.map((ev, i) => {
            if (ev.type === "steps")
              return (
                <li key={i} className="grid gap-2">
                  <p className="flex items-center gap-2">
                    <AgentChip id="mastermind" /> split the work into steps
                  </p>
                  <StepsView steps={ev.steps} />
                </li>
              );
            if (ev.type === "plan")
              return (
                <li key={i}>
                  <p className="flex items-center gap-2">
                    <AgentChip id="workhorse" /> built plan version {ev.round + 1}
                  </p>
                </li>
              );
            if (ev.type === "review")
              return (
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
            <li className="motion-safe:animate-pulse">
              <p className="flex items-center gap-2">
                <AgentChip id={active} /> is working…
              </p>
            </li>
          )}
        </ol>
      </details>
    </section>
  );
}
