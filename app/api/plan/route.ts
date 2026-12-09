import { z } from "zod";
import { EventInput } from "@/lib/schemas";
import { isSameOrigin, CROSS_SITE_ERROR } from "@/lib/origin";
import { createGuard, createQuota, configFromEnv, clientIp } from "@/lib/guard";
import { runTrio, type TrioEvent } from "@/lib/trio";
import { AgentError, usesGoEndpoint } from "@/lib/llm";

// Hard time limit for the whole run (Vercel kills the function after this).
export const maxDuration = 300;
const RUN_BUDGET_MS = 270_000; // leave headroom under maxDuration
const MAX_BODY_BYTES = 4_096;
const TIME_ZONE = process.env.EVENT_TIME_ZONE ?? "Asia/Kuala_Lumpur";

// Refuse runs once the Go monthly meter reaches this percent. 100 = only stop when Go itself is out.
const monthlyCap = Number(process.env.GO_MAX_MONTHLY_PERCENT);
const MAX_MONTHLY_PERCENT = monthlyCap > 0 && monthlyCap <= 100 ? monthlyCap : 100; // empty or junk means no extra cap

const guard = createGuard();
const quota = createQuota();

const fail = (status: number, error: string, retryAfter?: number) =>
  Response.json({ success: false, data: null, error }, { status, headers: retryAfter ? { "retry-after": String(retryAfter) } : undefined });

const todayIn = (tz: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());

export async function POST(req: Request) {
  if (!isSameOrigin(req)) return fail(403, CROSS_SITE_ERROR); // before the guard, so it costs no rate-limit slot
  const cfg = configFromEnv();
  const g = guard.check(clientIp(req), new Date(), cfg);
  if (!g.ok) return fail(g.status, g.error, g.retryAfter);

  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) return fail(413, "Request too large.");
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return fail(400, "Body must be JSON.");
  }
  const parsed = EventInput.safeParse(body);
  if (!parsed.success) return fail(400, z.prettifyError(parsed.error));

  const today = todayIn(TIME_ZONE);
  if (parsed.data.date < today) return fail(400, "The event date is in the past.");

  // Spend quota and a daily run only for a valid request that is about to start.
  // Go's meters only matter when the app runs on the Go endpoint; on pay-as-you-go
  // the credit balance is the cap, and your own Go use must not block the demo.
  if (usesGoEndpoint()) {
    const q = await quota(process.env.OPENCODE_API_KEY?.trim(), MAX_MONTHLY_PERCENT);
    if (!q.ok) return fail(q.status, q.error);
  }
  const run = guard.takeRun(new Date(), cfg);
  if (!run.ok) return fail(run.status, run.error, run.retryAfter);

  const deadline = Date.now() + RUN_BUDGET_MS;
  const encoder = new TextEncoder();
  // Aborts model calls when the user closes the tab (req.signal) or the stream is cancelled,
  // so we stop spending; after that nothing more is written to the closed stream.
  const abort = new AbortController();
  req.signal.addEventListener("abort", () => abort.abort(), { once: true });
  let closed = false;

  const stream = new ReadableStream({
    async start(controller) {
      const emit = (e: TrioEvent) => {
        if (closed || abort.signal.aborted) return;
        try {
          controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
        } catch {
          closed = true; // stream already gone
        }
      };
      try {
        await runTrio({ input: parsed.data, today, emit, signal: abort.signal, deadline });
      } catch (err: unknown) {
        // Only our own messages reach the client; anything else stays generic.
        emit({ type: "error", error: err instanceof AgentError ? err.message : "The agents could not finish. Please try again." });
      } finally {
        if (!closed) {
          closed = true;
          try {
            controller.close();
          } catch {
            // already closed by a cancel
          }
        }
      }
    },
    cancel() {
      closed = true;
      abort.abort();
    },
  });

  return new Response(stream, {
    headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" },
  });
}
