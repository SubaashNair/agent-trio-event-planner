// chatJSON against a mocked fetch: no network or real key needed.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { chatJSON, AgentError, NOT_CONFIGURED, type CallContext } from "./llm.ts";

const Shape = z.object({ n: z.number() });
const realFetch = globalThis.fetch;
const ENV_KEYS = ["OPENCODE_API_KEY", "OPENCODE_MODEL", "OPENCODE_BASE_URL"] as const;
const savedEnv: Record<string, string | undefined> = {};
const setEnv = (key: string, value: string | undefined) => {
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
};

let calls: { url: string; body: { messages: { role: string; content: string }[] } }[] = [];
function mockFetch(replies: (string | number)[]) {
  calls = [];
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), body: JSON.parse(String(init?.body)) });
    const r = replies.shift();
    if (typeof r === "number") return new Response("oops", { status: r });
    return Response.json({ choices: [{ message: { content: r ?? "" } }] });
  }) as typeof fetch;
}

// AbortSignal.timeout() does not keep the event loop alive, so a test waiting only on it can be
// cancelled by the runner before the timer fires. Hold the loop open with a ref'd interval.
let keepAlive: ReturnType<typeof setInterval> | undefined;

beforeEach(() => {
  keepAlive = setInterval(() => {}, 1_000);
  for (const k of ENV_KEYS) savedEnv[k] = process.env[k];
  setEnv("OPENCODE_API_KEY", "test-key");
  setEnv("OPENCODE_MODEL", "test-model");
  setEnv("OPENCODE_BASE_URL", undefined);
});
afterEach(() => {
  clearInterval(keepAlive);
  globalThis.fetch = realFetch;
  for (const k of ENV_KEYS) setEnv(k, savedEnv[k]);
});

const ctx = (): CallContext => ({
  signal: new AbortController().signal,
  deadline: Date.now() + 30_000,
  sessionId: "s1",
});

test("chatJSON parses a valid reply on the first call", async () => {
  mockFetch(['Sure: {"n": 3}']);
  assert.deepEqual(await chatJSON(Shape, "sys", "user", ctx()), { n: 3 });
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /\/chat\/completions$/);
});

test("chatJSON repairs once with the schema error", async () => {
  mockFetch(['{"n": "three"}', '{"n": 3}']);
  assert.deepEqual(await chatJSON(Shape, "sys", "user", ctx()), { n: 3 });
  assert.equal(calls.length, 2);
  const repair = calls[1].body.messages;
  assert.equal(repair[2].role, "assistant");
  assert.match(repair[3].content, /did not match the schema/);
});

test("chatJSON throws AgentError when the reply is invalid twice", async () => {
  mockFetch(["no json here", '{"m": 1}']);
  await assert.rejects(
    chatJSON(Shape, "sys", "user", ctx()),
    (e) => e instanceof AgentError && /invalid JSON twice/.test(e.message),
  );
});

test("chatJSON reports an HTTP failure as AgentError", async () => {
  mockFetch([500]);
  await assert.rejects(
    chatJSON(Shape, "sys", "user", ctx()),
    (e) => e instanceof AgentError && /HTTP 500/.test(e.message),
  );
});

test("chatJSON refuses to call without a key or model", async () => {
  mockFetch(['{"n": 1}']);
  setEnv("OPENCODE_API_KEY", undefined);
  await assert.rejects(
    chatJSON(Shape, "sys", "user", ctx()),
    (e) => e instanceof AgentError && e.message === NOT_CONFIGURED && !/OPENCODE/.test(e.message),
  );
  setEnv("OPENCODE_API_KEY", "test-key");
  setEnv("OPENCODE_MODEL", "");
  await assert.rejects(
    chatJSON(Shape, "sys", "user", ctx()),
    (e) => e instanceof AgentError && e.message === NOT_CONFIGURED,
  );
  assert.equal(calls.length, 0);
});

test("chatJSON reports a per-call timeout as AgentError", async () => {
  calls = [];
  // Never answers; only the timeout signal (deadline ~1.2s away) ends the call.
  globalThis.fetch = ((_url: string | URL | Request, init?: RequestInit) =>
    new Promise((_resolve, reject) =>
      init?.signal?.addEventListener("abort", () => reject(init.signal?.reason)),
    )) as typeof fetch;
  const short: CallContext = { ...ctx(), deadline: Date.now() + 1_200 };
  await assert.rejects(
    chatJSON(Shape, "sys", "user", short),
    (e) => e instanceof AgentError && /longer than 1s/.test(e.message),
  );
});

test("chatJSON passes a client abort through, not as AgentError", async () => {
  globalThis.fetch = ((_url: string | URL | Request, init?: RequestInit) =>
    new Promise((_resolve, reject) =>
      init?.signal?.addEventListener("abort", () => reject(init.signal?.reason)),
    )) as typeof fetch;
  const ac = new AbortController();
  const p = chatJSON(Shape, "sys", "user", { ...ctx(), signal: ac.signal });
  ac.abort();
  await assert.rejects(p, (e) => !(e instanceof AgentError) && e instanceof Error && e.name === "AbortError");
});

test("chatJSON gives up before calling when less than a second is left", async () => {
  mockFetch(['{"n": 1}']);
  await assert.rejects(
    chatJSON(Shape, "sys", "user", { ...ctx(), deadline: Date.now() + 500 }),
    (e) => e instanceof AgentError && /Ran out of time/.test(e.message),
  );
  assert.equal(calls.length, 0);
});

test("chatJSON reports a non-JSON HTTP body as AgentError", async () => {
  globalThis.fetch = (async () => new Response("<html>Bad gateway</html>", { status: 200 })) as typeof fetch;
  await assert.rejects(
    chatJSON(Shape, "sys", "user", ctx()),
    (e) => e instanceof AgentError && /non-JSON HTTP response/.test(e.message),
  );
});

test("chatJSON treats a reply without choices[0].message.content as empty and repairs", async () => {
  const bodies: unknown[] = [{ choices: [] }, { choices: [{ message: { content: '{"n": 2}' } }] }];
  const sent: { messages: { role: string; content: string }[] }[] = [];
  globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    sent.push(JSON.parse(String(init?.body)));
    return Response.json(bodies.shift());
  }) as typeof fetch;
  assert.deepEqual(await chatJSON(Shape, "sys", "user", ctx()), { n: 2 });
  assert.equal(sent.length, 2);
  assert.equal(sent[1].messages[2].content, "(empty response)");
});
