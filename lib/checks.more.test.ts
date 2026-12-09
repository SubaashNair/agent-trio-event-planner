import { test } from "node:test";
import assert from "node:assert/strict";
import { runChecks, fixBudgetSum } from "./checks.ts";
import { clientIp, configFromEnv, quotaVerdict, type Usage } from "./guard.ts";
import { positiveInt, isRealIsoDate } from "./util.ts";
import type { Plan } from "./schemas.ts";

const input = { budget: 1000, date: "2026-12-20", guests: 20, currency: "MYR" };
const today = "2026-12-09";
const base: Plan = {
  schedule: [
    { start: "09:00", end: "10:00", activity: "Setup" },
    { start: "10:00", end: "12:00", activity: "Main" }, // adjacent, not overlapping
  ],
  budget: [
    { category: "Food", amount: 500, note: "" },
    { category: "Venue", amount: 420, note: "" },
    { category: "Contingency", amount: 80, note: "" },
  ],
  checklist: [
    { task: "Book venue", dueBy: today },
    { task: "Confirm", dueBy: input.date },
  ],
};
const budgetWith = (venue: number, contingency: number, category = "Contingency"): Plan => ({
  ...base,
  budget: [
    { category: "Food", amount: 500, note: "" },
    { category: "Venue", amount: venue, note: "" },
    { category, amount: contingency, note: "" },
  ],
});
const problems = (p: Plan, i = input) => runChecks(p, i, today).failures.map((f) => f.problem);

test("adjacent slots and deadlines on today or the event date pass", () => {
  assert.deepEqual(problems(base), []);
});

test("budget sum: off by 1 is tolerated, off by 2 is not", () => {
  assert.deepEqual(problems(budgetWith(421, 80)), []);
  assert.ok(problems(budgetWith(422, 80)).some((p) => p.includes("sum to 1002")));
});

test("a negative budget line fails", () => {
  const plan: Plan = {
    ...base,
    budget: [
      ...base.budget,
      { category: "Refund", amount: -10, note: "" },
      { category: "Decor", amount: 10, note: "" },
    ],
  };
  assert.ok(problems(plan).some((p) => p.includes("negative")));
});

test("contingency must be 5 to 10% inclusive, matched case-insensitively", () => {
  assert.deepEqual(problems(budgetWith(450, 50)), []);
  assert.deepEqual(problems(budgetWith(400, 100)), []);
  assert.ok(problems(budgetWith(460, 40)).some((p) => p.includes("Contingency is 4%")));
  assert.ok(problems(budgetWith(390, 110)).some((p) => p.includes("Contingency is 11%")));
  assert.deepEqual(problems(budgetWith(420, 80, "contingency reserve")), []);
});

test("schedule: end before start, zero-length and malformed times fail", () => {
  const slot = (start: string, end: string): Plan => ({ ...base, schedule: [{ start, end, activity: "X" }] });
  for (const [s, e] of [
    ["11:00", "10:00"],
    ["10:00", "10:00"],
    ["9:00", "10:00"],
    ["23:00", "24:00"],
    ["10:60", "11:00"],
  ]) {
    const ps = problems(slot(s, e));
    assert.equal(ps.length, 1, `${s}-${e}`);
    assert.match(ps[0], /valid HH:MM/);
  }
});

test("checklist: the day after the event fails", () => {
  const plan: Plan = { ...base, checklist: [{ task: "Late", dueBy: "2026-12-21" }] };
  assert.equal(runChecks(plan, input, today).ok, false);
});

test("warnings: whole per-guest cost, missing food, food in range", () => {
  const c = runChecks(base, input, today);
  assert.deepEqual(c.warnings, ["Total budget per guest: MYR 50."]);
  const noFood: Plan = {
    ...base,
    budget: [
      { category: "Venue", amount: 920, note: "" },
      { category: "Contingency", amount: 80, note: "" },
    ],
  };
  const w = runChecks(noFood, input, today);
  assert.equal(w.ok, true);
  assert.ok(w.warnings.includes("No food or catering line in the budget."));
  assert.ok(
    runChecks(base, { ...input, currency: "USD" }, today).warnings[0].startsWith("Total budget per guest: USD"),
  );
});

test("fixBudgetSum without a Contingency line", () => {
  const plan: Plan = {
    ...base,
    budget: [
      { category: "Food", amount: 500, note: "" },
      { category: "Venue", amount: 420, note: "" },
    ],
  };
  const fixed = fixBudgetSum(plan, 1000);
  assert.deepEqual(fixed.budget.at(-1), { category: "Contingency", amount: 80, note: "Added to balance the total." });
  assert.equal(plan.budget.length, 2); // not mutated
  assert.equal(runChecks(fixed, input, today).ok, true);

  const over: Plan = {
    ...base,
    budget: [
      { category: "Food", amount: 700, note: "" },
      { category: "Venue", amount: 420, note: "" },
    ],
  };
  assert.equal(fixBudgetSum(over, 1000), over); // can't fix by adding a line
  assert.equal(fixBudgetSum(base, 1000), base); // already balanced
});

test("fixBudgetSum: overspend is taken from Contingency down to 5%, then the largest line", () => {
  const fixed = fixBudgetSum(budgetWith(520, 80), 1000); // sum 1100
  assert.equal(
    fixed.budget.reduce((a, l) => a + l.amount, 0),
    1000,
  );
  assert.equal(fixed.budget[2].amount, 50);
  assert.equal(fixed.budget[1].amount, 450); // Venue (520) is the largest other line
});

test("positiveInt and isRealIsoDate edge cases", () => {
  assert.equal(positiveInt(undefined, 7), 7);
  assert.equal(positiveInt("-3", 7), 7);
  assert.equal(positiveInt("2.5", 7), 7);
  assert.equal(positiveInt("1e3", 7), 1000);
  assert.equal(isRealIsoDate("2026-1-05"), false);
  assert.equal(isRealIsoDate("2027-02-29"), false);
  assert.equal(isRealIsoDate("2024-02-29"), true);
  assert.equal(isRealIsoDate("abcd-ef-gh"), false);
  assert.equal(isRealIsoDate("2026-12-20T00:00"), false);
});

const usage = (monthly: number, weekly = "ok"): Usage => ({
  rolling: { status: "ok", percent: 1 },
  weekly: { status: weekly, percent: 1 },
  monthly: { status: "ok", percent: monthly },
});

test("quotaVerdict: cap is inclusive, any rate-limited meter blocks", () => {
  assert.deepEqual(quotaVerdict(usage(49), 50), { ok: true });
  const atCap = quotaVerdict(usage(50), 50);
  assert.equal(!atCap.ok && atCap.status, 429);
  const weekly = quotaVerdict(usage(1, "rate-limited"), 100);
  assert.equal(!weekly.ok && weekly.status, 429);
});

test("clientIp and configFromEnv edge cases", () => {
  const req = (h: Record<string, string>) => new Request("http://x", { headers: h });
  assert.equal(clientIp(req({ "x-real-ip": " 1.2.3.4 " })), "1.2.3.4");
  assert.equal(clientIp(req({ "x-vercel-forwarded-for": "8.8.8.8, 9.9.9.9" })), "8.8.8.8");
  assert.equal(clientIp(req({})), "unknown");
  const c = configFromEnv({ ACCESS_UNTIL: " 2026-12-31T00:00:00Z ", RATE_LIMIT_PER_HOUR: "10", MAX_RUNS_PER_DAY: "3" });
  assert.deepEqual(c, { accessUntil: "2026-12-31T00:00:00Z", perIpPerHour: 10, maxRunsPerDay: 3 });
});
