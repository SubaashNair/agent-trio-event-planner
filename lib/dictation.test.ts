import { test } from "node:test";
import assert from "node:assert/strict";
import { CUTOFF, MAX_CHARS, join, missingFields } from "./dictation.ts";

test("join: collapses whitespace and trims", () => {
  assert.equal(join("", "  hello   world "), "hello world");
  assert.equal(join("a fest", "for 200\npeople"), "a fest for 200 people");
});

test("join: caps the result at MAX_CHARS", () => {
  assert.equal(join("x".repeat(MAX_CHARS), "more").length, MAX_CHARS);
});

test("CUTOFF: matches 'done' only at the end, with optional punctuation", () => {
  for (const s of ["budget 5000 done", "budget 5000 Done.", "ok DONE!  ", "done,"]) assert.ok(CUTOFF.test(s), s);
  for (const s of ["done with the venue then", "abandoned", "undone thing"]) assert.ok(!CUTOFF.test(s), s);
  assert.equal("a picnic done.".replace(CUTOFF, "").trim(), "a picnic");
});

test("missingFields: lists required fields that are null or absent, in form order", () => {
  assert.deepEqual(missingFields({}), ["eventType", "date", "budget", "guests"]);
  assert.deepEqual(missingFields({ eventType: "Fest", date: null, budget: 10, guests: undefined, notes: null }), [
    "date",
    "guests",
  ]);
  assert.deepEqual(missingFields({ eventType: "Fest", date: "2030-01-01", budget: 10, guests: 5 }), []);
});
