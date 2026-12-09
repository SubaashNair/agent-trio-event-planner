import { test } from "node:test";
import assert from "node:assert/strict";
import { createGuard, clientIp, configFromEnv, quotaVerdict, type GuardConfig, type Usage } from "./guard.ts";

const cfg: GuardConfig = { perIpPerHour: 2, maxRunsPerDay: 3 };
const at = (iso: string) => new Date(iso);
const req = (headers: Record<string, string>) => new Request("http://localhost/api/plan", { headers });

test("guard.check: each IP has its own hourly allowance", () => {
  const g = createGuard();
  const now = at("2026-12-09T10:00:00Z");
  assert.equal(g.check("1.1.1.1", now, cfg).ok, true);
  assert.equal(g.check("1.1.1.1", now, cfg).ok, true);
  assert.deepEqual(g.check("1.1.1.1", now, cfg), {
    ok: false,
    status: 429,
    error: "Too many requests. Try again later.",
    retryAfter: 3600,
  });
  assert.equal(g.check("2.2.2.2", now, cfg).ok, true, "another IP is not affected");
});

test("guard.check: the window slides, so requests older than an hour stop counting", () => {
  const g = createGuard();
  assert.equal(g.check("ip", at("2026-12-09T10:00:00Z"), cfg).ok, true);
  assert.equal(g.check("ip", at("2026-12-09T10:30:00Z"), cfg).ok, true);
  assert.equal(g.check("ip", at("2026-12-09T10:59:59Z"), cfg).ok, false);
  assert.equal(g.check("ip", at("2026-12-09T11:00:00Z"), cfg).ok, true, "the 10:00 hit has expired");
  assert.equal(g.check("ip", at("2026-12-09T11:00:01Z"), cfg).ok, false, "the 10:30 hit still counts");
});

test("guard.check: rejected requests do not extend the block", () => {
  const g = createGuard();
  const t0 = at("2026-12-09T10:00:00Z");
  g.check("ip", t0, cfg);
  g.check("ip", t0, cfg);
  for (let i = 0; i < 5; i++) assert.equal(g.check("ip", at("2026-12-09T10:10:00Z"), cfg).ok, false);
  assert.equal(g.check("ip", at("2026-12-09T11:00:00Z"), cfg).ok, true);
});

test("guard.check: demo window closes after ACCESS_UNTIL and an invalid value fails closed", () => {
  const g = createGuard();
  const until = { ...cfg, accessUntil: "2026-12-09T12:00:00Z" };
  assert.equal(g.check("a", at("2026-12-09T12:00:00Z"), until).ok, true, "the cutoff instant itself is open");
  assert.deepEqual(g.check("b", at("2026-12-09T12:00:01Z"), until), {
    ok: false,
    status: 403,
    error: "This demo has closed.",
  });
  const broken = g.check("c", at("2026-12-09T10:00:00Z"), { ...cfg, accessUntil: "not a date" });
  assert.equal(broken.ok, false);
  assert.equal(!broken.ok && broken.status, 503);
  assert.doesNotMatch(!broken.ok ? broken.error : "", /ACCESS_UNTIL/, "no env var names reach the client");
});

test("guard.check: a closed demo does not use up the IP's allowance", () => {
  const g = createGuard();
  const closed = { ...cfg, accessUntil: "2026-01-01T00:00:00Z" };
  const now = at("2026-12-09T10:00:00Z");
  for (let i = 0; i < 5; i++) assert.equal(g.check("ip", now, closed).ok, false);
  assert.equal(g.check("ip", now, cfg).ok, true);
});

test("guard.takeRun: daily cap, reset at UTC midnight, independent of check()", () => {
  const g = createGuard();
  const day1 = at("2026-12-09T23:59:00Z");
  for (let i = 0; i < 3; i++) assert.equal(g.takeRun(day1, cfg).ok, true);
  assert.deepEqual(g.takeRun(day1, cfg), {
    ok: false,
    status: 429,
    error: "Daily limit reached. Try again tomorrow.",
    retryAfter: 60,
  });
  assert.equal(g.check("ip", day1, cfg).ok, true, "per-IP check does not look at the daily cap");
  assert.equal(g.takeRun(at("2026-12-10T00:00:00Z"), cfg).ok, true, "new UTC day starts at zero");
});

test("guard: separate guards do not share state", () => {
  const a = createGuard();
  const b = createGuard();
  const now = at("2026-12-09T10:00:00Z");
  a.check("ip", now, cfg);
  a.check("ip", now, cfg);
  assert.equal(a.check("ip", now, cfg).ok, false);
  assert.equal(b.check("ip", now, cfg).ok, true);
});

test("guard: many distinct IPs (prune path) keep working", () => {
  const g = createGuard();
  const old = at("2026-12-09T08:00:00Z");
  for (let i = 0; i < 1_100; i++) g.check(`10.0.${i >> 8}.${i & 255}`, old, cfg);
  const now = at("2026-12-09T10:00:00Z");
  assert.equal(g.check("10.0.0.0", now, cfg).ok, true);
  assert.equal(g.check("10.0.0.0", now, cfg).ok, true);
  assert.equal(g.check("10.0.0.0", now, cfg).ok, false);
});

test("clientIp: header precedence and fallbacks", () => {
  assert.equal(clientIp(req({ "x-vercel-forwarded-for": "203.0.113.7", "x-real-ip": "198.51.100.1" })), "203.0.113.7");
  assert.equal(clientIp(req({ "x-vercel-forwarded-for": " 203.0.113.7 , 10.0.0.1" })), "203.0.113.7");
  assert.equal(clientIp(req({ "x-real-ip": " 198.51.100.1 " })), "198.51.100.1");
  assert.equal(clientIp(req({ "x-forwarded-for": "6.6.6.6" })), "unknown", "client-set x-forwarded-for is ignored");
  assert.equal(clientIp(req({ "x-vercel-forwarded-for": "  ", "x-real-ip": "198.51.100.1" })), "198.51.100.1");
  assert.equal(clientIp(req({})), "unknown");
});

test("configFromEnv: defaults, trimming and blank ACCESS_UNTIL", () => {
  assert.deepEqual(configFromEnv({}), { accessUntil: undefined, perIpPerHour: 6, maxRunsPerDay: 150 });
  assert.deepEqual(configFromEnv({ ACCESS_UNTIL: "   ", RATE_LIMIT_PER_HOUR: " 10 ", MAX_RUNS_PER_DAY: "-1" }), {
    accessUntil: undefined,
    perIpPerHour: 10,
    maxRunsPerDay: 150,
  });
  assert.equal(configFromEnv({ ACCESS_UNTIL: " 2026-12-31T00:00:00Z " }).accessUntil, "2026-12-31T00:00:00Z");
});

test("quotaVerdict: all meters fine passes; just under the cap passes", () => {
  const ok = { status: "ok", percent: 10 };
  const usage: Usage = { rolling: ok, weekly: ok, monthly: { status: "ok", percent: 79.9 } };
  assert.deepEqual(quotaVerdict(usage, 80), { ok: true });
  const limited = quotaVerdict({ ...usage, weekly: { status: "rate-limited", percent: 100 } }, 80);
  assert.equal(limited.ok, false);
});

test("guard: 429s carry Retry-After seconds (hourly window, then UTC midnight)", () => {
  const g = createGuard();
  const cfg: GuardConfig = { perIpPerHour: 1, maxRunsPerDay: 1 };
  const t0 = new Date("2026-05-01T22:00:00Z");
  assert.equal(g.check("1.1.1.1", t0, cfg).ok, true);
  const hourly = g.check("1.1.1.1", new Date(t0.getTime() + 10 * 60_000), cfg);
  assert.ok(!hourly.ok && hourly.status === 429 && hourly.retryAfter === 50 * 60);
  assert.equal(g.takeRun(t0, cfg).ok, true);
  const daily = g.takeRun(t0, cfg);
  assert.ok(!daily.ok && daily.status === 429 && daily.retryAfter === 2 * 3600);
});
