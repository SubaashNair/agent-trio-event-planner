// Request/response helpers shared by the API routes in app/api/*.
import { createQuota } from "./guard.ts";

/** Time zone for "today" (event dates, intake prompts). */
export const TIME_ZONE = process.env.EVENT_TIME_ZONE ?? "Asia/Kuala_Lumpur";

// Refuse runs once the Go monthly meter reaches this percent. 100 = only stop when Go itself is out.
const monthlyCap = Number(process.env.GO_MAX_MONTHLY_PERCENT);
export const MAX_MONTHLY_PERCENT = monthlyCap > 0 && monthlyCap <= 100 ? monthlyCap : 100; // empty or junk means no extra cap

/** One Go usage-meter check (and one 60s cache) shared by every route. */
export const quota = createQuota();

/** The JSON error envelope, with a Retry-After header (seconds) when given. */
export const fail = (status: number, error: string, retryAfter?: number) =>
  Response.json(
    { success: false, data: null, error },
    { status, headers: retryAfter ? { "retry-after": String(retryAfter) } : undefined },
  );

/** YYYY-MM-DD for now in the given time zone. */
export const todayIn = (tz: string, now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(now);

/** Request body cap for the API routes: 1,500 characters of 3-byte UTF-8 text (CJK) plus JSON overhead fits. */
export const MAX_BODY_BYTES = 8_192;

export type BodyResult = { ok: true; json: unknown } | { ok: false; response: Response };

/** Read a JSON body of at most `maxBytes` UTF-8 bytes: 413 when larger, 400 when not JSON. */
export async function readJsonBody(req: Request, maxBytes: number): Promise<BodyResult> {
  const declared = Number(req.headers.get("content-length"));
  const tooLarge = () => ({ ok: false as const, response: fail(413, "Request too large.") });
  if (declared > maxBytes) return tooLarge(); // reject before reading when the client says it is too big
  const raw = await req.text();
  if (Buffer.byteLength(raw, "utf8") > maxBytes) return tooLarge();
  try {
    return { ok: true, json: JSON.parse(raw) };
  } catch {
    return { ok: false, response: fail(400, "Body must be JSON.") };
  }
}
