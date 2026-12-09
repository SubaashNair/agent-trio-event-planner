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

const ctx = (): CallContext => ({ signal: new AbortController().signal, deadline: Date.now() + 30_000, sessionId: "s1" });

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
  await assert.rejects(chatJSON(Shape, "sys", "user", ctx()), (e) => e instanceof AgentError && /invalid JSON twice/.test(e.message));
});

test("chatJSON reports an HTTP failure as AgentError", async () => {
  mockFetch([500]);
  await assert.rejects(chatJSON(Shape, "sys", "user", ctx()), (e) => e instanceof AgentError && /HTTP 500/.test(e.message));
});

test("chatJSON refuses to call without a key or model", async () => {
  mockFetch(['{"n": 1}']);
  setEnv("OPENCODE_API_KEY", undefined);
  await assert.rejects(chatJSON(Shape, "sys", "user", ctx()), (e) => e instanceof AgentError && e.message === NOT_CONFIGURED && !/OPENCODE/.test(e.message));
  setEnv("OPENCODE_API_KEY", "test-key");
  setEnv("OPENCODE_MODEL", "");
  await assert.rejects(chatJSON(Shape, "sys", "user", ctx()), (e) => e instanceof AgentError && e.message === NOT_CONFIGURED);
  assert.equal(calls.length, 0);
});
