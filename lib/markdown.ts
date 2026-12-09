import type { Plan } from "./schemas.ts";

// Pipes and newlines would break a Markdown table cell.
const cell = (s: string | null | undefined) => (s ?? "").replace(/\|/g, "\\|").replace(/\s*\n\s*/g, " ");

/**
 * Builds a Markdown version of a plan (budget table, schedule table, checklist) for copying.
 * Pure: no DOM or clipboard access, so it is unit-tested directly.
 *
 * @param plan The finished plan.
 * @param currency ISO currency code shown with the amounts, e.g. "MYR".
 */
export function planToMarkdown(plan: Plan, currency: string): string {
  const total = plan.budget.reduce((a, l) => a + l.amount, 0);
  const lines = [
    "## Budget",
    "",
    `| Category | Amount (${cell(currency)}) | Note |`,
    "| --- | ---: | --- |",
    ...plan.budget.map((b) => `| ${cell(b.category)} | ${b.amount} | ${cell(b.note)} |`),
    `| **Total** | **${total}** | |`,
    "",
    "## Schedule",
    "",
    "| Time | Activity | Owner |",
    "| --- | --- | --- |",
    ...plan.schedule.map((s) => `| ${cell(s.start)}–${cell(s.end)} | ${cell(s.activity)} | ${cell(s.owner)} |`),
    "",
    "## Checklist",
    "",
    ...plan.checklist.map((c) => `- [ ] ${cell(c.task)} (due ${cell(c.dueBy)}${c.owner ? `, ${cell(c.owner)}` : ""})`),
  ];
  return lines.join("\n") + "\n";
}
