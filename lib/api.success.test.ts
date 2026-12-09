// Happy paths for the POST handlers with fetch mocked: no API key or network needed.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module"; // Node >= 22.15

// Resolve "@/..." and extensionless imports for plain node, as in api.test.ts.
const root = new URL("../", import.meta.url);
registerHooks({
  resolve(specifier, context, next) {
    const spec = specifier.startsWith("@/") ? new URL(specifier.slice(2), root).href : specifier;
    try {
      return next(spec, context);
    } catch (err) {
      if (/^(\.|file:)/.test(spec) && !/\.[cm]?[jt]sx?$/.test(spec)) return next(`${spec}.ts`, context);
      throw err;
    }
  },
});

const plan = await import("../app/api/plan/route.ts");
const intake = await import("../app/api/intake/route.ts");

// Pin guard and model settings; a non-Go base URL skips the usage-meter fetch.
const TEST_ENV = {
  ACCESS_UNTIL: undefined,
  RATE_LIMIT_PER_HOUR: "6",
  MAX_RUNS_PER_DAY: "150",
  OPENCODE_API_KEY: "test-key",
  OPENCODE_MODEL: "test-model",
  OPENCODE_BASE_URL: "https://example.test/v1",
} as const;
const savedEnv: Record<string, string | undefined> = {};
const setEnv = (key: string, value: string | undefined) => {
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
};
const realFetch = globalThis.fetch;
before(() => {
  for (const [key, value] of Object.entries(TEST_ENV)) {
    savedEnv[key] = process.env[key];
    setEnv(key, value);
  }
});
after(() => {
  globalThis.fetch = realFetch;
  for (const [key, value] of Object.entries(savedEnv)) setEnv(key, value);
});

function mockFetch(replies: unknown[]) {
  globalThis.fetch = (async () =>
    Response.json({ choices: [{ message: { content: JSON.stringify(replies.shift() ?? {}) } }] })) as typeof fetch;
}

let ip = 0;
const post = (body: unknown) =>
  new Request("http://localhost/api", {
    method: "POST",
    headers: { "content-type": "application/json", "x-vercel-forwarded-for": `10.1.0.${++ip}` }, // fresh IP
    body: JSON.stringify(body),
  });

const steps = {
  summary: "A fest",
  assumptions: [],
  steps: ["a", "b", "c", "d"].map((id) => ({ id, section: "checklist", task: "t", owner: "o", doneWhen: "d" })),
};
const planReply = {
  schedule: [{ start: "10:00", end: "11:00", activity: "Opening", owner: null }],
  budget: [
    { category: "Venue", amount: 4700, note: "" },
    { category: "Contingency", amount: 300, note: "" },
  ],
  checklist: [{ task: "Book venue", dueBy: "2099-11-01", owner: null }],
};

test("/api/plan streams NDJSON events ending in done", async () => {
  mockFetch([steps, planReply, { verdict: "pass", issues: [], risks: [] }]);
  const res = await plan.POST(
    post({ eventType: "College fest", date: "2099-12-20", budget: 5000, currency: "MYR", guests: 200, notes: "" }),
  );
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type") ?? "", /application\/x-ndjson/);
  const events = (await res.text())
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l) as { type: string });
  assert.deepEqual(events.map((e) => e.type).slice(0, 2), ["status", "steps"]);
  assert.equal(events.at(-1)?.type, "done");
});

test("/api/intake returns the extracted fields", async () => {
  mockFetch([{ eventType: "Wedding", date: "2099-06-01", budget: 20000, currency: "MYR", guests: 150, notes: null }]);
  const res = await intake.POST(post({ text: "A wedding for 150 guests on 1 June 2099, budget 20000 ringgit." }));
  assert.equal(res.status, 200);
  const j = (await res.json()) as { success: boolean; data: { eventType: string; guests: number } };
  assert.equal(j.success, true);
  assert.equal(j.data.eventType, "Wedding");
  assert.equal(j.data.guests, 150);
});

test("/api/intake returns 422 when no field could be extracted", async () => {
  mockFetch([{ eventType: null, date: null, budget: null, currency: null, guests: null, notes: null }]);
  const res = await intake.POST(post({ text: "Hmm, something next month maybe, not sure yet." }));
  assert.equal(res.status, 422);
  const j = (await res.json()) as { success: boolean; error: string };
  assert.equal(j.success, false);
  assert.match(j.error, /could not pick out any event details/);
});

test("/api/intake clears a date in the past and keeps the other fields", async () => {
  mockFetch([
    { eventType: "Birthday party", date: "2001-03-04", budget: 800, currency: "MYR", guests: 20, notes: null },
  ]);
  const res = await intake.POST(post({ text: "A birthday party for 20 on 4 March 2001, budget 800." }));
  assert.equal(res.status, 200);
  const j = (await res.json()) as { data: { date: string | null; guests: number } };
  assert.equal(j.data.date, null);
  assert.equal(j.data.guests, 20);
});

test("/api/intake enforces the daily run cap with Retry-After", async () => {
  const saved = process.env.MAX_RUNS_PER_DAY;
  process.env.MAX_RUNS_PER_DAY = "1";
  try {
    let res: Response | undefined;
    for (let i = 0; i < 3 && res?.status !== 429; i++) {
      mockFetch([{ eventType: "Wedding", date: null, budget: null, currency: null, guests: null, notes: null }]);
      res = await intake.POST(post({ text: "A small wedding sometime next year." }));
    }
    assert.equal(res?.status, 429);
    const wait = Number(res?.headers.get("retry-after"));
    assert.ok(wait >= 1 && wait <= 86_400, `retry-after ${wait} is within a day`);
    const j = (await res!.json()) as { error: string };
    assert.match(j.error, /Daily limit reached/);
  } finally {
    setEnv("MAX_RUNS_PER_DAY", saved);
  }
});
