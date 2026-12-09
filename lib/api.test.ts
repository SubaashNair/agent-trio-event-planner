// Calls the real POST handlers with bad requests. Every case returns before the quota check or any
// model call, so no API key or network is needed.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module"; // Node >= 22.15

// Next resolves "@/..." and extensionless imports; plain node does not. Teach it both for this file.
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

// Pin the guard settings configFromEnv reads (per request), so a local .env or shell can't change
// the outcome: demo open, 6 requests per IP per hour, default daily cap.
const GUARD_ENV = { ACCESS_UNTIL: undefined, RATE_LIMIT_PER_HOUR: "6", MAX_RUNS_PER_DAY: "150" } as const;
const savedEnv: Record<string, string | undefined> = {};
const setEnv = (key: string, value: string | undefined) => {
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
};
before(() => {
  for (const [key, value] of Object.entries(GUARD_ENV)) {
    savedEnv[key] = process.env[key];
    setEnv(key, value);
  }
});
after(() => {
  for (const [key, value] of Object.entries(savedEnv)) setEnv(key, value);
});

let ip = 0;
const post = (body: string) =>
  new Request("http://localhost/api", {
    method: "POST",
    headers: { "content-type": "application/json", "x-vercel-forwarded-for": `10.0.0.${++ip}` }, // fresh IP: never rate-limited
    body,
  });

async function expectError(res: Response, status: number, message?: string | RegExp) {
  assert.equal(res.status, status);
  const j = (await res.json()) as { success: boolean; data: unknown; error: string };
  assert.equal(j.success, false);
  assert.equal(j.data, null);
  if (typeof message === "string") assert.equal(j.error, message);
  else if (message) assert.match(j.error, message);
}

const event = { eventType: "College fest", date: "2099-12-20", budget: 5000, currency: "MYR", guests: 200, notes: "" };

test("/api/plan rejects invalid JSON, invalid input, past dates and oversize bodies", async () => {
  await expectError(await plan.POST(post("{not json")), 400, "Body must be JSON.");
  await expectError(await plan.POST(post(JSON.stringify({ ...event, budget: -5 }))), 400, /budget/);
  await expectError(await plan.POST(post(JSON.stringify({ ...event, date: "2026-02-31" }))), 400, /real date/);
  await expectError(
    await plan.POST(post(JSON.stringify({ ...event, date: "2000-01-01" }))),
    400,
    "The event date is in the past.",
  );
  await expectError(
    await plan.POST(post(JSON.stringify({ ...event, notes: "x".repeat(9000) }))),
    413,
    "Request too large.",
  );
});

test("/api/intake rejects invalid JSON, too-short text and oversize bodies", async () => {
  await expectError(await intake.POST(post("nope")), 400, "Body must be JSON.");
  await expectError(await intake.POST(post(JSON.stringify({ text: "hi" }))), 400, /sentence or two/);
  await expectError(await intake.POST(post(JSON.stringify({ words: "a college fest" }))), 400);
  await expectError(await intake.POST(post(JSON.stringify({ text: "x".repeat(9000) }))), 413, "Request too large.");
});

test("/api/plan rate-limits one IP after the hourly allowance", async () => {
  const same = () =>
    new Request("http://localhost/api/plan", {
      method: "POST",
      headers: { "x-vercel-forwarded-for": "10.9.9.9" },
      body: "{",
    });
  const limit = Number(GUARD_ENV.RATE_LIMIT_PER_HOUR);
  for (let i = 0; i < limit; i++) assert.equal((await plan.POST(same())).status, 400);
  const limited = await plan.POST(same());
  assert.match(limited.headers.get("retry-after") ?? "", /^3[56]\d\d$/); // about an hour
  await expectError(limited, 429, /Too many requests/);
});

test("both routes refuse a cross-site Origin with 403 before the guard, and allow same host", async () => {
  const withOrigin = (origin: string, host: string) =>
    new Request("http://localhost/api", {
      method: "POST",
      headers: { "content-type": "application/json", origin, host, "x-vercel-forwarded-for": `10.1.0.${++ip}` },
      body: "{",
    });
  await expectError(
    await plan.POST(withOrigin("https://evil.example", "app.example.com")),
    403,
    "Cross-site requests are not allowed.",
  );
  await expectError(
    await intake.POST(withOrigin("https://evil.example", "app.example.com")),
    403,
    "Cross-site requests are not allowed.",
  );
  // Same host passes the check and reaches the body parsing.
  await expectError(
    await plan.POST(withOrigin("https://app.example.com", "app.example.com")),
    400,
    "Body must be JSON.",
  );
  await expectError(
    await intake.POST(withOrigin("https://app.example.com", "app.example.com")),
    400,
    "Body must be JSON.",
  );
});

test("both routes return 403 once ACCESS_UNTIL has passed", async () => {
  process.env.ACCESS_UNTIL = "2000-01-01T00:00:00Z";
  try {
    await expectError(await plan.POST(post(JSON.stringify(event))), 403, "This demo has closed.");
    await expectError(
      await intake.POST(post(JSON.stringify({ text: "A college fest" }))),
      403,
      "This demo has closed.",
    );
  } finally {
    setEnv("ACCESS_UNTIL", GUARD_ENV.ACCESS_UNTIL);
  }
});

test("/api/intake rate-limits one IP after the hourly allowance, with Retry-After", async () => {
  const same = () =>
    new Request("http://localhost/api/intake", {
      method: "POST",
      headers: { "x-vercel-forwarded-for": "10.8.8.8" },
      body: "{",
    });
  const limit = Number(GUARD_ENV.RATE_LIMIT_PER_HOUR);
  for (let i = 0; i < limit; i++) assert.equal((await intake.POST(same())).status, 400);
  const limited = await intake.POST(same());
  assert.match(limited.headers.get("retry-after") ?? "", /^3[56]\d\d$/);
  await expectError(limited, 429, /Too many requests/);
});

test("a declared content-length over the limit is refused before the body is read", async () => {
  const req = new Request("http://localhost/api", {
    method: "POST",
    headers: { "content-length": "99999", "x-vercel-forwarded-for": `10.0.0.${++ip}` },
    body: "{}",
  });
  await expectError(await plan.POST(req), 413, "Request too large.");
  // Multi-byte text: under 8192 characters but over 8192 bytes.
  await expectError(await intake.POST(post(JSON.stringify({ text: "中".repeat(2800) }))), 413, "Request too large.");
});

test("a 1,500-character CJK description fits the body limit", async () => {
  const { readJsonBody, MAX_BODY_BYTES } = await import("./http.ts");
  const body = JSON.stringify({ text: "中".repeat(1500) }); // 4,511 bytes: over the old 4 KB cap
  assert.ok(Buffer.byteLength(body, "utf8") > 4_096);
  const read = await readJsonBody(new Request("http://localhost/api", { method: "POST", body }), MAX_BODY_BYTES);
  assert.equal(read.ok, true);
  // Through the route: one character over the schema limit gets the 400 text error, not 413.
  await expectError(await intake.POST(post(JSON.stringify({ text: "中".repeat(1501) }))), 400, /up to 1500 characters/);
});
