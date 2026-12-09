import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSaved, readSaved, writeSaved, SAVED_KEY, type SavedPlan } from "./saved.ts";

const saved: SavedPlan = {
  result: {
    steps: { summary: "s", assumptions: [], steps: [] },
    plan: { schedule: [], budget: [], checklist: [{ task: "t", dueBy: "d" }] },
    review: { verdict: "pass", issues: [], risks: [] },
    warnings: [],
    stoppedEarly: false,
  },
  request: { eventType: "Fest", date: "2030-01-01", budget: 100, currency: "MYR", guests: 10, notes: "" },
  currency: "MYR",
  rounds: 1,
  ticks: [0],
};

function memory() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    m,
  };
}

test("parseSaved: round-trips a saved plan", () => {
  assert.deepEqual(parseSaved(JSON.stringify(saved)), saved);
});

test("parseSaved: null for missing, corrupt or wrong-shaped data", () => {
  for (const raw of [
    null,
    "",
    "{",
    "null",
    "42",
    "[]",
    JSON.stringify({ ...saved, result: null }),
    JSON.stringify({ ...saved, currency: 1 }),
    JSON.stringify({ ...saved, result: { ...saved.result, plan: { schedule: [] } } }),
    JSON.stringify({ ...saved, result: { ...saved.result, warnings: [null] } }),
    JSON.stringify({ ...saved, result: { ...saved.result, plan: { ...saved.result.plan, checklist: [null] } } }),
    JSON.stringify({
      ...saved,
      result: { ...saved.result, plan: { ...saved.result.plan, budget: [{ category: "x" }] } },
    }),
    JSON.stringify({ ...saved, result: { ...saved.result, plan: { ...saved.result.plan, schedule: [42] } } }),
    JSON.stringify({ ...saved, result: { ...saved.result, review: { ...saved.result.review, verdict: "meh" } } }),
  ]) {
    assert.equal(parseSaved(raw), null, String(raw));
  }
});

test("parseSaved: drops bad ticks and defaults rounds", () => {
  const p = parseSaved(JSON.stringify({ ...saved, ticks: [1, "x", 2.5, 3], rounds: "two" }));
  assert.deepEqual(p?.ticks, [1, 3]);
  assert.equal(p?.rounds, 0);
});

test("readSaved/writeSaved: save, read, clear", () => {
  const store = memory();
  writeSaved(saved, store);
  assert.ok(store.m.has(SAVED_KEY));
  assert.deepEqual(readSaved(store), saved);
  writeSaved(null, store);
  assert.equal(readSaved(store), null);
});

test("readSaved/writeSaved: no storage (SSR) and throwing storage are harmless", () => {
  assert.equal(readSaved(), null); // no window in node
  assert.equal(readSaved(null), null);
  const broken = {
    getItem: () => {
      throw new Error("denied");
    },
    setItem: () => {
      throw new Error("quota");
    },
    removeItem: () => {
      throw new Error("x");
    },
  };
  assert.equal(readSaved(broken), null);
  assert.doesNotThrow(() => writeSaved(saved, broken));
  assert.doesNotThrow(() => writeSaved(null, broken));
  assert.doesNotThrow(() => writeSaved(saved));
});
