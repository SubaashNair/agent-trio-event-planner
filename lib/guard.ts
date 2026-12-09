// Abuse guardrails for a public demo that spends your API key.
// Open demo, no access code. Order per request: demo window -> per-IP rate, then (after the
// body is valid and the quota allows it) one daily run is taken.
import { z } from "zod";
import { positiveInt } from "./util.ts";

export type GuardResult = { ok: true } | { ok: false; status: number; error: string; retryAfter?: number }; // retryAfter: seconds, for a Retry-After header

export type GuardConfig = {
  accessUntil?: string; // ACCESS_UNTIL: ISO datetime; API closes after this
  perIpPerHour: number; // RATE_LIMIT_PER_HOUR
  maxRunsPerDay: number; // MAX_RUNS_PER_DAY
};

/** Read the guard settings from env vars; blank or invalid numbers fall back to safe defaults. */
export const configFromEnv = (env: Record<string, string | undefined> = process.env): GuardConfig => ({
  accessUntil: env.ACCESS_UNTIL?.trim() || undefined,
  perIpPerHour: positiveInt(env.RATE_LIMIT_PER_HOUR, 6),
  maxRunsPerDay: positiveInt(env.MAX_RUNS_PER_DAY, 150),
});

const HOUR_MS = 60 * 60 * 1000;
const PRUNE_ABOVE_IPS = 1_000;

// NOTE: in-memory state is per serverless instance, so limits are per instance.
// For a hard global cap add a Vercel Firewall rate-limit rule on /api/plan (or Upstash Redis).
/** In-memory abuse guard: `check` enforces the demo window and per-IP hourly rate, `takeRun` the daily cap. */
export function createGuard() {
  const hits = new Map<string, number[]>(); // mutated in place: cloning per request was O(n)
  let day = { key: "", count: 0 };

  function prune(t: number) {
    if (hits.size <= PRUNE_ABOVE_IPS) return;
    for (const [ip, times] of hits) if (t - times[times.length - 1] >= HOUR_MS) hits.delete(ip);
  }

  /** Demo window and per-IP rate. Does not spend a daily run. */
  function check(ip: string, now: Date, cfg: GuardConfig): GuardResult {
    if (cfg.accessUntil) {
      const cutoff = new Date(cfg.accessUntil);
      if (Number.isNaN(cutoff.getTime())) {
        console.error(`Invalid ACCESS_UNTIL: ${JSON.stringify(cfg.accessUntil)}`); // details stay in the server log
        return { ok: false, status: 503, error: "The server is not configured correctly right now." };
      }
      if (now > cutoff) return { ok: false, status: 403, error: "This demo has closed." };
    }
    const t = now.getTime();
    const recent = (hits.get(ip) ?? []).filter((h) => t - h < HOUR_MS);
    if (recent.length >= cfg.perIpPerHour) {
      const wait = Math.ceil((recent[0] + HOUR_MS - t) / 1000); // until the oldest hit leaves the window
      return { ok: false, status: 429, error: "Too many requests. Try again later.", retryAfter: Math.max(1, wait) };
    }
    hits.set(ip, [...recent, t]);
    prune(t);
    return { ok: true };
  }

  /** Spend one daily run. Call only when a run is about to start. */
  function takeRun(now: Date, cfg: GuardConfig): GuardResult {
    const dayKey = now.toISOString().slice(0, 10);
    const count = day.key === dayKey ? day.count : 0;
    if (count >= cfg.maxRunsPerDay) {
      const midnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
      return {
        ok: false,
        status: 429,
        error: "Daily limit reached. Try again tomorrow.",
        retryAfter: Math.max(1, Math.ceil((midnight - now.getTime()) / 1000)),
      };
    }
    day = { key: dayKey, count: count + 1 };
    return { ok: true };
  }

  return { check, takeRun };
}

/**
 * The visitor's IP from headers Vercel sets itself. Vercel overwrites client-sent IP headers, and
 * x-vercel-forwarded-for survives any proxy in front. The first x-forwarded-for entry is ignored:
 * off Vercel a client can set it to dodge the per-IP limit.
 */
export function clientIp(req: Request): string {
  return (
    req.headers.get("x-vercel-forwarded-for")?.split(",")[0].trim() || req.headers.get("x-real-ip")?.trim() || "unknown"
  );
}

// Global cap. Go's usage meters are shared by every instance, unlike the counters above.
// They also count everything else on the subscription, e.g. your own coding in OpenCode.
const Meter = z.object({ status: z.string(), percent: z.number() }); // percent is 0 to 100
const UsageReply = z.object({ usage: z.object({ rolling: Meter, weekly: Meter, monthly: Meter }) });
export type Usage = z.infer<typeof UsageReply>["usage"];

const USAGE_URL = "https://opencode.ai/inference/go/v1/usage";
const USAGE_CACHE_MS = 60_000;
const USAGE_TIMEOUT_MS = 5_000;

/** Block when the monthly meter is at or above the cap, or any usage meter reports "rate-limited". */
export function quotaVerdict(usage: Usage, maxMonthlyPercent: number): GuardResult {
  if (usage.monthly.percent >= maxMonthlyPercent) {
    return { ok: false, status: 429, error: "This demo has used up its model budget." };
  }
  if ([usage.rolling, usage.weekly, usage.monthly].some((m) => m.status === "rate-limited")) {
    return { ok: false, status: 429, error: "The model quota is used up for now. Try again later." };
  }
  return { ok: true };
}

/** The verdict from Go's meters, or null when they couldn't be read (caller fails open). */
async function fetchVerdict(
  fetchFn: typeof fetch,
  key: string,
  maxMonthlyPercent: number,
): Promise<GuardResult | null> {
  try {
    const res = await fetchFn(USAGE_URL, {
      headers: { authorization: `Bearer ${key}` },
      cache: "no-store",
      signal: AbortSignal.timeout(USAGE_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return quotaVerdict(UsageReply.parse(await res.json()).usage, maxMonthlyPercent);
  } catch (e: unknown) {
    console.warn("Go usage check skipped:", e instanceof Error ? e.message : e);
    return null;
  }
}

// NOTE: fails open when the usage endpoint is down, since the Go allowance is still the hard ceiling.
// Fail closed instead if you turn on Extra Usage. The 60s cache means a burst can overshoot the cap slightly.
// Only real readings are cached, so a transient failure is retried on the next request.
/** Usage-meter check with a 60s cache. Returns `{ ok: true }` when there is no key or the meters can't be read. */
export function createQuota(fetchFn: typeof fetch = fetch) {
  let cached: { at: number; result: GuardResult } | undefined;

  return async function quota(
    key: string | undefined,
    maxMonthlyPercent: number,
    now = Date.now(),
  ): Promise<GuardResult> {
    if (!key) return { ok: true }; // no key: llm.ts reports the clear "missing key" error instead
    if (cached && now - cached.at < USAGE_CACHE_MS) return cached.result;
    const result = await fetchVerdict(fetchFn, key, maxMonthlyPercent);
    if (!result) return { ok: true };
    cached = { at: now, result };
    return result;
  };
}
