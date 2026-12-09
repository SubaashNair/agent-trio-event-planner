// Minimal OpenAI-compatible client for the OpenCode Go endpoint. Plain fetch, no SDK.
import { z } from "zod";
import { positiveInt } from "./util.ts";

type Message = { role: "system" | "user" | "assistant"; content: string };

/** A model call failed in a way the user should see (timeout, bad reply, missing key). */
export class AgentError extends Error {}

/** Shown to the client when the model settings are missing; the log names the env vars. */
export const NOT_CONFIGURED = "The server is not configured to run plans right now.";

const MIN_CALL_MS = 1_000;
// Go's client rules: name the app in the user agent and send a stable session ID per conversation.
const USER_AGENT = "ai-event-planner/1.0";
const GO_BASE_URL = "https://opencode.ai/inference/go/v1";

/** Per-run context shared by every model call in one planning run. */
export interface CallContext {
  signal: AbortSignal;
  deadline: number; // epoch ms
  sessionId: string; // sent as x-opencode-session
}
const REPAIR_ECHO_CHARS = 4_000;

/** The part of an OpenAI-style chat completion we read. Anything else counts as an empty reply. */
const ChatReply = z.object({ choices: z.array(z.object({ message: z.object({ content: z.string() }) })).min(1) });

function llmConfig(env: Record<string, string | undefined> = process.env) {
  return {
    baseUrl: (env.OPENCODE_BASE_URL?.trim() || GO_BASE_URL).replace(/\/$/, ""),
    model: env.OPENCODE_MODEL?.trim() ?? "",
    key: env.OPENCODE_API_KEY?.trim() ?? "",
    timeoutMs: positiveInt(env.LLM_TIMEOUT_MS, 40_000),
    maxTokens: positiveInt(env.LLM_MAX_TOKENS, 3000),
    reasoningEffort: env.LLM_REASONING_EFFORT?.trim() || undefined, // e.g. "low"; omitted if unset
  };
}

/** True when OPENCODE_BASE_URL points at the OpenCode Go subscription endpoint. */
export function usesGoEndpoint(env: Record<string, string | undefined> = process.env): boolean {
  return llmConfig(env).baseUrl.includes("/inference/go");
}

async function complete(messages: Message[], { signal, deadline, sessionId }: CallContext): Promise<string> {
  const cfg = llmConfig();
  if (!cfg.key || !cfg.model) {
    console.error("Server is missing OPENCODE_API_KEY or OPENCODE_MODEL."); // details stay in the server log
    throw new AgentError(NOT_CONFIGURED);
  }

  // Each call gets its own timeout, but never past the run's overall deadline.
  const timeoutMs = Math.min(cfg.timeoutMs, deadline - Date.now());
  if (timeoutMs < MIN_CALL_MS) throw new AgentError("Ran out of time before the agents finished.");

  try {
    const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${cfg.key}`,
        "user-agent": USER_AGENT,
        "x-opencode-session": sessionId,
      },
      body: JSON.stringify({
        model: cfg.model,
        messages,
        max_tokens: cfg.maxTokens,
        temperature: 0.3,
        ...(cfg.reasoningEffort ? { reasoning_effort: cfg.reasoningEffort } : {}),
      }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]),
    });
    if (!res.ok) throw new AgentError(`Model call failed (HTTP ${res.status}).`);
    const reply = ChatReply.safeParse(await res.json()); // the timeout also covers a stalled body
    return reply.success ? reply.data.choices[0].message.content : "";
  } catch (e: unknown) {
    if (e instanceof AgentError) throw e;
    if (e instanceof Error && e.name === "TimeoutError")
      throw new AgentError(`Model took longer than ${Math.round(timeoutMs / 1000)}s.`);
    if (e instanceof SyntaxError) throw new AgentError("Model returned a non-JSON HTTP response.");
    throw e; // AbortError from the client leaving, or a network failure
  }
}

/** First complete top-level {...} that parses, skipping reasoning tags, prose and braces inside strings. */
export function extractJson(text: string): unknown {
  const clean = text.replace(/<(think|thought)>[\s\S]*?(<\/\1>|$)/g, "");
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
    } else if (ch === '"' && depth > 0) {
      inString = true;
    } else if (ch === "{") {
      if (depth === 0) start = i;
      depth++;
    } else if (ch === "}" && depth > 0) {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(clean.slice(start, i + 1));
        } catch {
          // not valid JSON (e.g. "{contingency}" in prose); keep scanning
        }
      }
    }
  }
  throw new Error("No JSON object in reply.");
}

type Attempt<T> = { ok: true; data: T } | { ok: false; error: string };

function attempt<T extends z.ZodType>(schema: T, text: string): Attempt<z.output<T>> {
  try {
    const r = schema.safeParse(extractJson(text));
    return r.success ? { ok: true, data: r.data } : { ok: false, error: r.error.message };
  } catch (e: unknown) {
    return { ok: false, error: e instanceof Error ? e.message : "Unreadable reply." };
  }
}

/** Call the model, parse with zod, one repair retry with the error. */
export async function chatJSON<T extends z.ZodType>(
  schema: T,
  system: string,
  user: string,
  ctx: CallContext,
): Promise<z.output<T>> {
  const messages: Message[] = [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
  const first = await complete(messages, ctx);
  const a = attempt(schema, first);
  if (a.ok) return a.data;

  const second = await complete(
    [
      ...messages,
      { role: "assistant", content: first.slice(0, REPAIR_ECHO_CHARS) || "(empty response)" },
      {
        role: "user",
        content: `That reply did not match the schema: ${a.error.slice(0, 800)}\nReturn only the corrected JSON.`,
      },
    ],
    ctx,
  );
  const b = attempt(schema, second);
  if (b.ok) return b.data;
  throw new AgentError("The model returned invalid JSON twice.");
}
