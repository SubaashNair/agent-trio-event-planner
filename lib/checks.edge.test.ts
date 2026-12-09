import { test } from "node:test";
import assert from "node:assert/strict";
import { runChecks, fixBudgetSum } from "./checks.ts";
import type { Plan } from "./schemas.ts";

const input = { budget: 1000, date: "2026-12-20", guests: 20, currency: "MYR" };
const today = "2026-12-09";
const plan = (patch: Partial<Plan> = {}): Plan => ({
  schedule: [{ start: "09:00", end: "10:00", activity: "Main" }],
  budget: [
    { category: "Catering", amount: 400, note: "" },
    { category: "Venue", amount: 500, note: "" },
    { category: "contingency fund", amount: 100, note: "" },
  ],
  checklist: [{ task: "Book venue", dueBy: today }],
  ...patch,
});
const problems = (p: Plan) => runChecks(p, input, today).failures;

test("contingency at exactly 5% and 10% passes, matched anywhere in the category name", () => {
  assert.deepEqual(problems(plan()), []);
  const five = plan({
    budget: [
      { category: "Food", amount: 450, note: "" },
      { category: "Venue", amount: 500, note: "" },
      { category: "Contingency", amount: 50, note: "" },
    ],
  });
  assert.deepEqual(problems(five), []);
});

test("every failure names its section", () => {
  const bad = plan({
    schedule: [{ start: "9:00", end: "10:00", activity: "Bad time" }],
    budget: [{ category: "Food", amount: 10, note: "" }],
    checklist: [{ task: "Late", dueBy: "2027-01-01" }],
  });
  const sections = new Set(problems(bad).map((f) => f.section));
  assert.deepEqual([...sections].sort(), ["budget", "checklist", "schedule"]);
});

test("schedule: midnight-crossing and 24:00 times fail; 23:59 end passes", () => {
  assert.equal(problems(plan({ schedule: [{ start: "22:00", end: "24:00", activity: "Late" }] })).length, 1);
  assert.deepEqual(problems(plan({ schedule: [{ start: "22:00", end: "23:59", activity: "Late" }] })), []);
});

test("schedule: unsorted slots are compared in time order", () => {
  const p = plan({
    schedule: [
      { start: "14:00", end: "15:00", activity: "C" },
      { start: "09:00", end: "10:00", activity: "A" },
      { start: "09:30", end: "11:00", activity: "B" },
    ],
  });
  const f = problems(p);
  assert.equal(f.length, 1);
  assert.match(f[0].problem, /"A".*"B"/);
});

test("checklist: impossible calendar dates fail even inside the range", () => {
  assert.equal(problems(plan({ checklist: [{ task: "x", dueBy: "2026-12-32" }] })).length, 1);
});

test("warnings: per-guest cost uses the currency; 2 decimals when not whole", () => {
  const w = runChecks(plan(), { ...input, guests: 3, currency: "USD" }, today).warnings;
  assert.equal(w[0], "Total budget per guest: USD 333.33.");
});

test("fixBudgetSum: an already balanced plan is returned as the same object", () => {
  const p = plan();
  assert.equal(fixBudgetSum(p, 1000), p);
});

test("fixBudgetSum: overspend with no Contingency line cannot be fixed", () => {
  const p = plan({ budget: [{ category: "Food", amount: 1200, note: "" }] });
  assert.equal(fixBudgetSum(p, 1000), p);
});

test("fixBudgetSum: the result always passes the budget-sum check when it changes", () => {
  for (const drift of [-150, -40, -1, 1, 40, 150]) {
    const p = plan({
      budget: [
        { category: "Food", amount: 400 + drift, note: "" },
        { category: "Venue", amount: 500, note: "" },
        { category: "Contingency", amount: 100, note: "" },
      ],
    });
    const fixed = fixBudgetSum(p, 1000);
    assert.equal(
      fixed.budget.reduce((a, l) => a + l.amount, 0),
      1000,
      `drift ${drift}`,
    );
    assert.deepEqual(problems(fixed), [], `drift ${drift}`);
  }
});
