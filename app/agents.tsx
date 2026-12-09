export type AgentId = "mastermind" | "workhorse" | "devils-advocate";

interface AgentMeta {
  name: string;
  role: string;
  tint: string; // Tailwind background class; the agent's colour everywhere on the page
}

export const AGENTS: Record<AgentId, AgentMeta> = {
  mastermind: { name: "Mastermind", role: "Breaks your event into steps and assigns each one.", tint: "bg-signal" },
  workhorse: { name: "Workhorse", role: "Builds the schedule, budget split and checklist.", tint: "bg-mint" },
  "devils-advocate": {
    name: "Devil's Advocate",
    role: "Hunts for what will go wrong and sends it back.",
    tint: "bg-lilac",
  },
};

export function AgentChip({ id }: { id: AgentId }) {
  return <span className={`chip ${AGENTS[id].tint}`}>{AGENTS[id].name}</span>;
}

interface AgentCardsProps {
  active?: AgentId; // the agent working right now, if a run is in progress
}

/** The team, staggered like a hand of cards. The one at work lifts and pulses. */
export function AgentCards({ active }: AgentCardsProps) {
  const ids = Object.keys(AGENTS) as AgentId[];
  return (
    <ol className="grid gap-4" aria-label="The agents">
      {ids.map((id, i) => {
        const working = active === id;
        return (
          <li
            key={id}
            className={`panel p-4 transition-transform motion-reduce:transition-none ${working ? "-translate-x-1 -translate-y-1 shadow-[9px_9px_0_var(--color-ink)]" : ""}`}
            style={{ marginLeft: `${i * 1.25}rem` }}
          >
            <div className="flex items-center justify-between gap-3">
              <AgentChip id={id} />
              {working && (
                // Announced by the page's single status line, so no live region here.
                <span className="flex items-center gap-2 text-sm font-semibold">
                  <span
                    className={`size-2.5 border border-ink ${AGENTS[id].tint} motion-safe:animate-pulse`}
                    aria-hidden="true"
                  />
                  Working
                </span>
              )}
            </div>
            <p className="mt-2 text-[0.95rem] leading-snug">{AGENTS[id].role}</p>
          </li>
        );
      })}
    </ol>
  );
}
