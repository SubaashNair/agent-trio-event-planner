import { test } from "node:test";
import assert from "node:assert/strict";
import { EventInput, EventDraft, MastermindOut, Plan, Review } from "./schemas.ts";

const validInput = {
  eventType: "College fest",
  date: "2026-12-20",
  budget: 5000,
  currency: "myr",
  guests: 200,
  notes: " outdoors ",
};

test("EventInput: accepts a valid event, trims and uppercases", () => {
  const e = EventInput.parse({ ...validInput, currency: " usd " });
  assert.equal(e.currency, "USD");
  assert.equal(e.notes, "outdoors");
  assert.equal(e.eventType, "College fest");
});

test("EventInput: defaults currency to MYR and notes to empty", () => {
  const { currency, notes, ...rest } = validInput;
  void currency;
  void notes;
  const e = EventInput.parse(rest);
  assert.equal(e.currency, "MYR");
  assert.equal(e.notes, "");
});

test("EventInput: rejects bad values", () => {
  const bad: Record<string, unknown>[] = [
    { date: "2026-02-30" },
    { date: "20/12/2026" },
    { budget: 10.5 },
    { budget: 0 },
    { budget: 10_000_001 },
    { guests: 100_001 },
    { guests: 0 },
    { eventType: "x" },
    { eventType: "x".repeat(61) },
    { currency: "RM" },
    { currency: "MY1" },
    { notes: "n".repeat(501) },
  ];
  for (const patch of bad) {
    assert.equal(EventInput.safeParse({ ...validInput, ...patch }).success, false, JSON.stringify(patch));
  }
  assert.equal(EventInput.safeParse({ ...validInput, budget: "5000" }).success, false); // no coercion on the API
});

test("EventDraft: empty, too long, too large and long notes", () => {
  assert.deepEqual(EventDraft.parse({}), {});
  assert.equal(EventDraft.parse({ eventType: "x".repeat(61) }).eventType, null);
  assert.equal(EventDraft.parse({ budget: 10_000_001 }).budget, null);
  assert.equal(EventDraft.parse({ guests: 2.5 }).guests, null);
  assert.equal(EventDraft.parse({ notes: "n".repeat(600) }).notes?.length, 500);
});

const step = (id: string, section = "budget") => ({ id, section, task: "Do it", owner: "Workhorse", doneWhen: "Done" });

test("MastermindOut: needs 4 steps, keeps at most 8, checks sections", () => {
  const ok = MastermindOut.parse({ summary: "s", assumptions: [], steps: ["1", "2", "3", "4"].map((i) => step(i)) });
  assert.equal(ok.steps.length, 4);
  assert.equal(
    MastermindOut.safeParse({ summary: "s", assumptions: [], steps: ["1", "2", "3"].map((i) => step(i)) }).success,
    false,
  );
  const many = MastermindOut.parse({
    summary: "s",
    assumptions: ["a"],
    steps: Array.from({ length: 10 }, (_, i) => step(String(i))),
  });
  assert.equal(many.steps.length, 8);
  assert.equal(
    MastermindOut.safeParse({
      summary: "s",
      assumptions: [],
      steps: [step("1", "venue"), step("2"), step("3"), step("4")],
    }).success,
    false,
  );
});

test("Plan: valid plan, null owners allowed, whole-number amounts only", () => {
  const plan = {
    schedule: [{ start: "09:00", end: "10:00", activity: "Setup", owner: null }],
    budget: [{ category: "Food", amount: 100, note: "" }],
    checklist: [{ task: "Book", dueBy: "2026-12-10", owner: null }],
  };
  assert.equal(Plan.safeParse(plan).success, true);
  assert.equal(Plan.safeParse({ ...plan, budget: [{ category: "Food", amount: 100.5, note: "" }] }).success, false);
  assert.equal(Plan.safeParse({ ...plan, budget: [{ category: "Food", amount: 100 }] }).success, false); // note required
  assert.equal(Plan.safeParse({ schedule: [], budget: [] }).success, false);
});

test("Review: verdict and severity are closed sets", () => {
  const review = {
    verdict: "revise",
    issues: [{ severity: "high", section: "budget", problem: "p", fix: "f" }],
    risks: ["r"],
  };
  assert.equal(Review.safeParse(review).success, true);
  assert.equal(Review.safeParse({ ...review, verdict: "maybe" }).success, false);
  assert.equal(Review.safeParse({ ...review, issues: [{ ...review.issues[0], severity: "critical" }] }).success, false);
  assert.equal(Review.safeParse({ verdict: "pass", issues: [] }).success, false); // risks required
});
