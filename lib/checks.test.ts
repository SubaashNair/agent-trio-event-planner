import { test } from "node:test";
import assert from "node:assert/strict";
import { runChecks, fixBudgetSum } from "./checks.ts";
import { createGuard, createQuota, configFromEnv, clientIp, type GuardConfig } from "./guard.ts";
import { extractJson, usesGoEndpoint } from "./llm.ts";
import { positiveInt, isRealIsoDate } from "./util.ts";
import { EventDraft, type Plan } from "./schemas.ts";

const input = { budget: 1000, date: "2026-12-20", guests: 20, currency: "MYR" };
const today = "2026-12-09";
const good: Plan = {
  schedule: [
    { start: "09:00", end: "10:00", activity: "Setup" },
    { start: "10:15", end: "12:00", activity: "Main" },
  ],
  budget: [
    { category: "Food", amount: 500, note: "MYR 25 per guest" },
    { category: "Venue", amount: 420, note: "" },
    { category: "Contingency", amount: 80, note: "" },
  ],
  checklist: [{ task: "Book venue", dueBy: "2026-12-10" }],
};

test("a sound plan passes", () => {
  const c = runChecks(good, input, today);
  assert.deepEqual(c.failures, []);
  assert.equal(c.ok, true);
});

test("catches sum, contingency, overlap, bad time and dates", () => {
  const bad: Plan = {
    schedule: [
      { start: "09:00", end: "11:00", activity: "A" },
      { start: "10:00", end: "12:00", activity: "B" },
      { start: "23:00", end: "01:00", activity: "Late" },
    ],
    budget: [{ category: "Food", amount: 900, note: "" }],
    checklist: [
      { task: "Past", dueBy: "2026-12-01" },
      { task: "After", dueBy: "2026-12-21" },
      { task: "Vague", dueBy: "soon" },
    ],
  };
  const c = runChecks(bad, input, today);
  const count = (s: string) => c.failures.filter((f) => f.section === s).length;
  assert.equal(c.ok, false);
  assert.equal(count("budget"), 2); // sum + no contingency
  assert.equal(count("schedule"), 2); // past-midnight + overlap
  assert.equal(count("checklist"), 3);
});

test("food share outside 15 to 60% is a warning, not a failure", () => {
  const plan = {
    ...good,
    budget: [
      { category: "Catering", amount: 100, note: "" },
      { category: "Venue", amount: 820, note: "" },
      { category: "Contingency", amount: 80, note: "" },
    ],
  };
  const c = runChecks(plan, input, today);
  assert.equal(c.ok, true);
  assert.ok(c.warnings.some((w) => w.includes("Food is 10%")));
});

const amountOf = (p: Plan, cat: string) => p.budget.find((l) => l.category === cat)?.amount;
const withVenue = (amount: number): Plan => ({
  ...good,
  budget: good.budget.map((l) => (l.category === "Venue" ? { ...l, amount } : l)),
});

test("fixBudgetSum: small drift goes to Contingency, without mutating", () => {
  const off = withVenue(410); // sum 990
  const fixed = fixBudgetSum(off, 1000);
  assert.equal(amountOf(fixed, "Contingency"), 90);
  assert.equal(off.budget[2].amount, 80);
  assert.equal(fixBudgetSum(good, 1000), good);
});

test("fixBudgetSum keeps Contingency within 5 to 10% (live run pushed it to 13%)", () => {
  const fixed = fixBudgetSum(withVenue(370), 1000); // sum 950: +50 would make Contingency 13%
  assert.equal(amountOf(fixed, "Contingency"), 100); // capped at 10%
  assert.equal(amountOf(fixed, "Food"), 530); // rest goes to the largest other line
  assert.equal(runChecks(fixed, input, today).ok, true);

  const over = fixBudgetSum(
    { ...good, budget: good.budget.map((l) => (l.category === "Contingency" ? { ...l, amount: 30 } : l)) },
    1000,
  ); // 3%, sum 950
  assert.equal(amountOf(over, "Contingency"), 80);
  assert.equal(runChecks(over, input, today).ok, true);
});

const cfg: GuardConfig = { perIpPerHour: 2, maxRunsPerDay: 3 };
const now = new Date("2026-12-09T10:00:00Z");

test("guard: per-IP limit, daily cap, window", () => {
  const { check, takeRun } = createGuard();
  assert.equal(check("1.1.1.1", now, cfg).ok, true);
  assert.equal(check("1.1.1.1", now, cfg).ok, true);
  const limited = check("1.1.1.1", now, cfg); // limit is 2 per hour
  assert.equal(!limited.ok && limited.status, 429);
  assert.equal(check("2.2.2.2", now, cfg).ok, true); // other IPs unaffected
  assert.equal(check("1.1.1.1", new Date(now.getTime() + 60 * 60 * 1000), cfg).ok, true); // window slides

  // The daily cap is only spent by takeRun (BUG-12): checks alone never use it up.
  const day = { ...cfg, maxRunsPerDay: 2 };
  assert.equal(takeRun(now, day).ok, true);
  assert.equal(takeRun(now, day).ok, true);
  const capped = takeRun(now, day);
  assert.equal(!capped.ok && capped.status, 429);

  const closed = createGuard().check("4.4.4.4", now, { ...cfg, accessUntil: "2026-12-09T09:00:00Z" });
  assert.equal(!closed.ok && closed.status, 403);
});

test("guard: env parsing fails safe (BUG-06)", () => {
  const c = configFromEnv({ RATE_LIMIT_PER_HOUR: "", MAX_RUNS_PER_DAY: "abc", ACCESS_UNTIL: " " });
  assert.equal(c.perIpPerHour, 6);
  assert.equal(c.maxRunsPerDay, 150);
  assert.equal(c.accessUntil, undefined);
  assert.equal(positiveInt("0", 9), 9);
  assert.equal(positiveInt(" 12 ", 9), 12);
  const typo = createGuard().check("5.5.5.5", now, { ...cfg, accessUntil: "2026-13-45" });
  assert.equal(!typo.ok && typo.status, 503);
});

test("clientIp trusts only Vercel-set headers and skips blanks", () => {
  const req = (h: Record<string, string>) => new Request("http://x", { headers: h });
  assert.equal(clientIp(req({ "x-vercel-forwarded-for": "8.8.8.8", "x-real-ip": "1.1.1.1" })), "8.8.8.8");
  assert.equal(clientIp(req({ "x-vercel-forwarded-for": " ", "x-real-ip": "1.1.1.1" })), "1.1.1.1");
  // A client-supplied x-forwarded-for must not pick the rate-limit bucket.
  assert.equal(clientIp(req({ "x-forwarded-for": "6.6.6.6" })), "unknown");
});

test("schedule: one long slot overlapping several (BUG-03), empty sections (BUG-10)", () => {
  const plan: Plan = {
    ...good,
    schedule: [
      { start: "09:00", end: "17:00", activity: "All day" },
      { start: "10:00", end: "11:00", activity: "B" },
      { start: "12:00", end: "13:00", activity: "C" },
    ],
  };
  const overlaps = runChecks(plan, input, today).failures.filter((f) => f.problem.includes("overlaps"));
  assert.equal(overlaps.length, 2);
  const empty = runChecks({ ...good, schedule: [], checklist: [] }, input, today);
  assert.deepEqual(empty.failures.map((f) => f.section).sort(), ["checklist", "schedule"]);
});

test("real calendar dates (BUG-09) and per-guest decimals (BUG-13)", () => {
  assert.equal(isRealIsoDate("2026-02-31"), false);
  assert.equal(isRealIsoDate("2026-12-32"), false);
  assert.equal(isRealIsoDate("2028-02-29"), true);
  const plan = { ...good, checklist: [{ task: "Ghost", dueBy: "2026-11-31" }] };
  assert.equal(runChecks(plan, { ...input, date: "2027-01-10" }, "2026-11-01").ok, false);
  const c = runChecks(good, { ...input, budget: 200, guests: 500 }, today);
  assert.ok(c.warnings.includes("Total budget per guest: MYR 0.40."));
});

test("extractJson: prose braces, strings with braces, think tags, several blocks (BUG-04)", () => {
  assert.deepEqual(extractJson('Here: {"a":1}\nI set {contingency} to balance.'), { a: 1 });
  assert.deepEqual(extractJson('{"note":"use } and { freely","b":[1]}'), { note: "use } and { freely", b: [1] });
  assert.deepEqual(extractJson('<think>maybe {"x":0}</think>{"y":2}'), { y: 2 });
  assert.deepEqual(extractJson('{bad} then {"z":3} and {"w":4}'), { z: 3 });
  assert.deepEqual(extractJson('```json\n{"q":"say \\"hi\\" }"}\n```'), { q: 'say "hi" }' });
  assert.throws(() => extractJson("no json here"));
});

test("quota: monthly cap, rate-limited window, cache, fail open", async () => {
  const meters = (monthly: number, rolling = "ok") => ({
    usage: {
      rolling: { status: rolling, percent: 10 },
      weekly: { status: "ok", percent: 20 },
      monthly: { status: "ok", percent: monthly },
    },
  });
  let calls = 0;
  const serve = (body: unknown, status = 200) =>
    (async () => (calls++, Response.json(body, { status }))) as unknown as typeof fetch;

  assert.equal((await createQuota(serve(meters(40)))("k", 50)).ok, true);
  const over = await createQuota(serve(meters(50)))("k", 50);
  assert.equal(!over.ok && over.status, 429);
  const limited = await createQuota(serve(meters(40, "rate-limited")))("k", 50);
  assert.equal(!limited.ok && limited.status, 429);

  calls = 0;
  const q = createQuota(serve(meters(40)));
  await q("k", 50, 0);
  await q("k", 50, 59_000);
  assert.equal(calls, 1);
  await q("k", 50, 61_000);
  assert.equal(calls, 2);

  assert.equal((await createQuota(serve({ error: "nope" }, 403))("k", 50)).ok, true);
  assert.equal((await createQuota(serve({ unexpected: true }))("k", 50)).ok, true);
});

test("quota: no key skips the call; failures are not cached (BUG-12)", async () => {
  let calls = 0;
  let healthy = false;
  const meters = {
    usage: {
      rolling: { status: "ok", percent: 1 },
      weekly: { status: "ok", percent: 1 },
      monthly: { status: "ok", percent: 90 },
    },
  };
  const flaky = (async () => (
    calls++,
    healthy ? Response.json(meters) : new Response("down", { status: 503 })
  )) as unknown as typeof fetch;
  const q = createQuota(flaky);
  assert.equal((await q(undefined, 50, 0)).ok, true);
  assert.equal(calls, 0);
  assert.equal((await q("k", 50, 0)).ok, true); // down: fail open, not cached
  healthy = true;
  const over = await q("k", 50, 1_000); // retried at once, sees the 90% meter
  assert.equal(calls, 2);
  assert.equal(!over.ok && over.status, 429);
});

test("Go usage check only applies to the Go endpoint", () => {
  assert.equal(usesGoEndpoint({ OPENCODE_BASE_URL: "https://opencode.ai/inference/go/v1" }), true);
  assert.equal(usesGoEndpoint({ OPENCODE_BASE_URL: "https://opencode.ai/inference/openai/v1" }), false);
  assert.equal(usesGoEndpoint({}), true); // Go is the default endpoint
});

test(".env.example never holds a real key (it is committed)", async () => {
  const { readFileSync } = await import("node:fs");
  const text = readFileSync(new URL("../.env.example", import.meta.url), "utf8");
  assert.match(text, /^OPENCODE_API_KEY=$/m);
  assert.doesNotMatch(text, /oc_sk_/);
});

test("EventDraft: keeps good fields, nulls bad ones without failing", () => {
  const d = EventDraft.parse({
    eventType: "College fest",
    date: "2026-02-31",
    budget: 5000,
    currency: "rm",
    guests: "many",
    notes: " outdoors ",
  });
  assert.deepEqual(d, {
    eventType: "College fest",
    date: null,
    budget: 5000,
    currency: null,
    guests: null,
    notes: "outdoors",
  });
  assert.deepEqual(EventDraft.parse({ date: "2026-12-20", currency: "myr" }), { date: "2026-12-20", currency: "MYR" });
  assert.deepEqual(EventDraft.parse({ budget: "5000", guests: "200", notes: null }), {
    budget: 5000,
    guests: 200,
    notes: null,
  });
  assert.deepEqual(EventDraft.parse({ budget: "", guests: 0 }), { budget: null, guests: null });
});
