import { test } from "node:test";
import assert from "node:assert/strict";
import { readStream } from "./stream.ts";
import type { TrioEvent } from "./trio.ts";

/** A Response whose body arrives in exactly these chunks. */
function chunked(chunks: string[]): Response {
  const enc = new TextEncoder();
  return new Response(
    new ReadableStream<Uint8Array>({
      start(c) {
        for (const ch of chunks) c.enqueue(enc.encode(ch));
        c.close();
      },
    }),
  );
}

const status = JSON.stringify({ type: "status", agent: "mastermind", round: 0 });
const err = JSON.stringify({ type: "error", error: "boom" });

async function collect(chunks: string[]) {
  const seen: TrioEvent[] = [];
  const finished = await readStream(chunked(chunks), (e) => seen.push(e));
  return { seen, finished };
}

test("readStream: joins lines split across chunks", async () => {
  const all = `${status}\n${err}\n`;
  const { seen, finished } = await collect([all.slice(0, 7), all.slice(7, 30), all.slice(30)]);
  assert.deepEqual(
    seen.map((e) => e.type),
    ["status", "error"],
  );
  assert.equal(finished, true);
});

test("readStream: handles a last line with no trailing newline", async () => {
  const { seen, finished } = await collect([`${status}\n`, err]);
  assert.deepEqual(
    seen.map((e) => e.type),
    ["status", "error"],
  );
  assert.equal(finished, true);
});

test("readStream: skips blank lines", async () => {
  const { seen } = await collect([`\n${status}\n\n`]);
  assert.equal(seen.length, 1);
});

test("readStream: premature EOF (no done/error event) returns false", async () => {
  const { seen, finished } = await collect([`${status}\n`, `${status}\n`]);
  assert.equal(seen.length, 2);
  assert.equal(finished, false);
});

test("readStream: an empty body returns false", async () => {
  assert.equal((await collect([])).finished, false);
});

test("readStream: a truncated JSON line throws", async () => {
  await assert.rejects(collect([`${status}\n`, status.slice(0, 10)]), SyntaxError);
});

test("readStream: a response with no body throws", async () => {
  await assert.rejects(
    readStream(new Response(null), () => {}),
    /Empty response stream/,
  );
});
