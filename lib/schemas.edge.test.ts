import { test } from "node:test";
import assert from "node:assert/strict";
import { EventInput, EventDraft, MastermindOut, Plan, Review } from "./schemas.ts";

const validInput = { eventType: "Wedding", date: "2026-12-20", budget: 5000, currency: "MYR", guests: 200, notes: "" };
const ok = (patch: Record<string, unknown>) => EventInput.safeParse({ ...validInput, ...patch }).success;

test("EventInput: boundary values are accepted", () => {
  assert.equal(ok({ budget: 1 }), true);
  assert.equal(ok({ budget: 10_000_000 }), true);
  assert.equal(ok({ guests: 1 }), true);
  assert.equal(ok({ guests: 100_000 }), true);
  assert.equal(ok({ eventType: "ab" }), true);
  assert.equal(ok({ eventType: "x".repeat(60) }), true);
  assert.equal(ok({ notes: "n".repeat(500) }), true);
  assert.equal(ok({ date: "2028-02-29" }), true);
});

test("EventInput: wrong types and missing fields are rejected", () => {
  assert.equal(ok({ budget: "5000" }), false, "strings are not coerced for the real request");
  assert.equal(ok({ guests: null }), false);
  assert.equal(ok({ date: 20261220 }), false);
  assert.equal(ok({ eventType: "  a  " }), false, "trimmed before the length check");
  const { guests, ...noGuests } = validInput;
  void guests;
  assert.equal(EventInput.safeParse(noGuests).success, false);
  assert.equal(EventInput.safeParse(null).success, false);
});

test("EventInput: unknown keys are dropped", () => {
  const e = EventInput.parse({ ...validInput, admin: true }) as Record<string, unknown>;
  assert.equal("admin" in e, false);
});

test("EventDraft: coerces numeric strings, nulls the rest", () => {
  const d = EventDraft.parse({ budget: "1200", guests: "30", currency: "usd", date: "2026-02-31", eventType: 5 });
  assert.equal(d.budget, 1200);
  assert.equal(d.guests, 30);
  assert.equal(d.currency, "USD");
  assert.equal(d.date, null);
  assert.equal(d.eventType, null);
});

test("EventDraft: notes are trimmed and cut to 500 characters", () => {
  assert.equal(EventDraft.parse({ notes: "  hi  " }).notes, "hi");
  assert.equal(EventDraft.parse({ notes: "n".repeat(900) }).notes?.length, 500);
});

test("MastermindOut: rejects an unknown section and fewer than 4 steps", () => {
  const step = (id: string, section = "budget") => ({ id, section, task: "t", owner: "o", doneWhen: "d" });
  const base = { summary: "s", assumptions: [] };
  assert.equal(MastermindOut.safeParse({ ...base, steps: [step("1"), step("2"), step("3")] }).success, false);
  assert.equal(
    MastermindOut.safeParse({ ...base, steps: [step("1"), step("2"), step("3"), step("4", "venue")] }).success,
    false,
  );
  assert.equal(
    MastermindOut.parse({ ...base, steps: Array.from({ length: 4 }, (_, i) => step(String(i))) }).steps.length,
    4,
  );
});

test("Plan: empty sections parse (the checks flag them, not the schema)", () => {
  assert.equal(Plan.safeParse({ schedule: [], budget: [], checklist: [] }).success, true);
  assert.equal(Plan.safeParse({ schedule: [], budget: [] }).success, false, "missing checklist");
  assert.equal(
    Plan.safeParse({ schedule: [], budget: [{ category: "Food", amount: "10", note: "" }], checklist: [] }).success,
    false,
  );
});

test("Review: empty issues and risks are a valid pass", () => {
  assert.equal(Review.safeParse({ verdict: "pass", issues: [], risks: [] }).success, true);
  assert.equal(Review.safeParse({ verdict: "pass", issues: [] }).success, false, "risks are required");
  const issue = { severity: "high", section: "food", problem: "p", fix: "f" };
  assert.equal(Review.safeParse({ verdict: "revise", issues: [issue], risks: [] }).success, false);
});
