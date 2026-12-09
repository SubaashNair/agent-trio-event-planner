// runTrio against a mocked fetch: the three agents' replies are scripted, no network needed.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module"; // Node >= 22.15

// trio.ts uses extensionless imports (as Next allows); teach plain node to resolve them, as in api.test.ts.
registerHooks({
  resolve(specifier, context, next) {
    try {
      return next(specifier, context);
    } catch (err) {
      if (/^(\.|file:)/.test(specifier) && !/\.[cm]?[jt]sx?$/.test(specifier)) return next(`${specifier}.ts`, context);
      throw err;
    }
  },
});

const { runTrio } = await import("./trio.ts");
type TrioEvent = Parameters<Parameters<typeof runTrio>[0]["emit"]>[0];

const realFetch = globalThis.fetch;
const ENV_KEYS = ["OPENCODE_API_KEY", "OPENCODE_MODEL", "OPENCODE_BASE_URL"] as const;
const savedEnv: Record<string, string | undefined> = {};
const setEnv = (key: string, value: string | undefined) => {
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
};
let callCount = 0;
function mockFetch(replies: unknown[]) {
  callCount = 0;
  globalThis.fetch = (async () => {
    callCount++;
    return Response.json({ choices: [{ message: { content: JSON.stringify(replies.shift() ?? {}) } }] });
  }) as typeof fetch;
}
beforeEach(() => {
  for (const k of ENV_KEYS) savedEnv[k] = process.env[k];
  setEnv("OPENCODE_API_KEY", "test-key");
  setEnv("OPENCODE_MODEL", "test-model");
  setEnv("OPENCODE_BASE_URL", undefined);
});
afterEach(() => {
  globalThis.fetch = realFetch;
  for (const k of ENV_KEYS) setEnv(k, savedEnv[k]);
});

const input = { eventType: "College fest", date: "2099-12-20", budget: 5000, currency: "MYR", guests: 200, notes: "" };
const today = "2099-01-01";
const steps = {
  summary: "A fest",
  assumptions: [],
  steps: ["a", "b", "c", "d"].map((id) => ({ id, section: "checklist", task: "t", owner: "o", doneWhen: "d" })),
};
const plan = {
  schedule: [
    { start: "10:00", end: "11:00", activity: "Opening", owner: null },
    { start: "11:00", end: "12:00", activity: "Talks", owner: null },
  ],
  budget: [
    { category: "Venue", amount: 4700, note: "" },
    { category: "Contingency", amount: 300, note: "" },
  ],
  checklist: [{ task: "Book venue", dueBy: "2099-11-01", owner: null }],
};
const pass = { verdict: "pass", issues: [], risks: ["Rain"] };
const revise = {
  verdict: "revise",
  issues: [{ severity: "medium", section: "schedule", problem: "p", fix: "f" }],
  risks: [],
};

function run(deadlineMs: number) {
  const events: TrioEvent[] = [];
  const result = runTrio({
    input,
    today,
    emit: (e) => events.push(e),
    signal: new AbortController().signal,
    deadline: Date.now() + deadlineMs,
  });
  return { events, result };
}

test("runTrio finishes after one round when the reviewer passes the plan", async () => {
  mockFetch([steps, plan, pass]);
  const { events, result } = run(270_000);
  const r = await result;
  assert.equal(r.review.verdict, "pass");
  assert.equal(r.stoppedEarly, false);
  assert.equal(callCount, 3);
  assert.equal(events.at(-1)?.type, "done");
});

test("runTrio sends the plan back once, then passes", async () => {
  mockFetch([steps, plan, revise, plan, pass]);
  const { events, result } = run(270_000);
  const r = await result;
  assert.equal(r.review.verdict, "pass");
  assert.equal(callCount, 5);
  assert.deepEqual(
    events.filter((e) => e.type === "plan").map((e) => (e as { round: number }).round),
    [0, 1],
  );
});

test("runTrio stops early when too little time is left for a fix round", async () => {
  mockFetch([steps, plan, revise]);
  const { result } = run(30_000);
  const r = await result;
  assert.equal(r.review.verdict, "revise");
  assert.equal(r.stoppedEarly, true);
  assert.equal(callCount, 3);
});

test("runTrio stops at the fix-round limit with the plan still at 'revise'", async () => {
  mockFetch([steps, plan, revise, plan, revise, plan, revise]);
  const { events, result } = run(10 * 60_000);
  const r = await result;
  assert.equal(r.review.verdict, "revise");
  assert.equal(r.stoppedEarly, false, "the round limit, not time, ended the run");
  assert.equal(callCount, 7); // Mastermind + 3 x (Workhorse + Devil's Advocate)
  assert.deepEqual(
    events.filter((e) => e.type === "review").map((e) => (e as { round: number }).round),
    [0, 1, 2],
  );
  assert.equal(events.at(-1)?.type, "done");
});
