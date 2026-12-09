import { test } from "node:test";
import assert from "node:assert/strict";
import { planToMarkdown } from "./markdown.ts";

const plan = {
  schedule: [
    { start: "15:00", end: "15:30", activity: "Guest arrival", owner: "Greeter" },
    { start: "15:30", end: "16:00", activity: "Games", owner: null },
  ],
  budget: [
    { category: "Venue", amount: 900, note: "Room | hire" },
    { category: "Food", amount: 4100, note: "Buffet" },
  ],
  checklist: [
    { task: "Book venue", dueBy: "2026-12-16", owner: "Logistics lead" },
    { task: "Buy balloons", dueBy: "2026-12-28", owner: null },
  ],
};

test("planToMarkdown: budget table with total, schedule and checklist", () => {
  const md = planToMarkdown(plan, "MYR");
  assert.match(md, /\| Category \| Amount \(MYR\) \| Note \|/);
  assert.match(md, /\| Venue \| 900 \| Room \\\| hire \|/);
  assert.match(md, /\| \*\*Total\*\* \| \*\*5000\*\* \| \|/);
  assert.match(md, /\| 15:00–15:30 \| Guest arrival \| Greeter \|/);
  assert.match(md, /\| 15:30–16:00 \| Games \|  \|/);
  assert.match(md, /- \[ \] Book venue \(due 2026-12-16, Logistics lead\)/);
  assert.match(md, /- \[ \] Buy balloons \(due 2026-12-28\)\n/);
});

test("planToMarkdown: empty plan still has the section headings", () => {
  const md = planToMarkdown({ schedule: [], budget: [], checklist: [] }, "USD");
  for (const h of ["## Budget", "## Schedule", "## Checklist"]) assert.ok(md.includes(h));
  assert.match(md, /\*\*0\*\*/);
});
