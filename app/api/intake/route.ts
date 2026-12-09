import { z } from "zod";
import { EventDraft } from "@/lib/schemas";
import { isSameOrigin, CROSS_SITE_ERROR } from "@/lib/origin";
import { createGuard, configFromEnv, clientIp } from "@/lib/guard";
import { chatJSON, AgentError, usesGoEndpoint } from "@/lib/llm";
import { fail, readJsonBody, todayIn, quota, TIME_ZONE, MAX_MONTHLY_PERCENT, MAX_BODY_BYTES } from "@/lib/http";
import { message } from "@/lib/trio";
import { INTAKE_PROMPT } from "@/lib/prompts";

// Turns a spoken or typed description into form fields. One model call (two with a repair).
export const maxDuration = 60;
const CALL_BUDGET_MS = 45_000;

const Body = z.object({ text: z.string().trim().min(5).max(1500) });

// Own counters, so describing an event does not use up the planning limits in /api/plan.
// The Go usage check (`quota`) is shared: there is one meter behind both routes.
const guard = createGuard();

export async function POST(req: Request) {
  if (!isSameOrigin(req)) return fail(403, CROSS_SITE_ERROR); // before the guard, so it costs no rate-limit slot
  const cfg = configFromEnv();
  const g = guard.check(clientIp(req), new Date(), cfg);
  if (!g.ok) return fail(g.status, g.error, g.retryAfter);

  const read = await readJsonBody(req, MAX_BODY_BYTES);
  if (!read.ok) return read.response;
  const body = Body.safeParse(read.json);
  if (!body.success) return fail(400, "Describe the event in a sentence or two (up to 1500 characters).");

  // Same global stop as /api/plan: no spending once the Go meters are out or past the cap.
  if (usesGoEndpoint()) {
    const q = await quota(process.env.OPENCODE_API_KEY?.trim(), MAX_MONTHLY_PERCENT);
    if (!q.ok) return fail(q.status, q.error);
  }
  const run = guard.takeRun(new Date(), cfg);
  if (!run.ok) return fail(run.status, run.error, run.retryAfter);

  const now = new Date();
  const today = todayIn(TIME_ZONE, now); // YYYY-MM-DD
  const weekday = new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, weekday: "long" }).format(now);
  try {
    const draft = await chatJSON(EventDraft, INTAKE_PROMPT, message({ today, weekday, description: body.data.text }), {
      signal: req.signal,
      deadline: Date.now() + CALL_BUDGET_MS,
      sessionId: crypto.randomUUID(),
    });
    if (Object.values(draft).every((v) => v == null)) {
      // notes alone are a valid follow-up
      return fail(
        422,
        "I could not pick out any event details. Say the type, date, budget and guest count, or fill them in below.",
      );
    }
    // A date in the past is a mishearing or a wrong year: leave it for the user to fill in.
    const data: EventDraft = draft.date && draft.date < today ? { ...draft, date: null } : draft;
    return Response.json({ success: true, data, error: null }, { headers: { "cache-control": "no-store" } });
  } catch (err: unknown) {
    return fail(
      502,
      err instanceof AgentError
        ? err.message
        : "Could not read the description. Please try again or fill in the details.",
    );
  }
}
