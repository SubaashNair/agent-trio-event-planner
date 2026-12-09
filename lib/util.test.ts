import { test } from "node:test";
import assert from "node:assert/strict";
import { positiveInt, isRealIsoDate } from "./util.ts";

test("positiveInt: accepts whole numbers above zero, with surrounding spaces", () => {
  assert.equal(positiveInt("1", 9), 1);
  assert.equal(positiveInt(" 42 ", 9), 42);
  assert.equal(positiveInt("1e3", 9), 1000);
});

test("positiveInt: falls back for missing, blank, zero, negative, decimal and junk", () => {
  for (const raw of [undefined, "", "   ", "0", "-3", "2.5", "abc", "12abc", "NaN", "Infinity"]) {
    assert.equal(positiveInt(raw, 7), 7, JSON.stringify(raw));
  }
});

test("isRealIsoDate: leap years and month ends", () => {
  assert.equal(isRealIsoDate("2024-02-29"), true);
  assert.equal(isRealIsoDate("2000-02-29"), true, "divisible by 400 is a leap year");
  assert.equal(isRealIsoDate("1900-02-29"), false, "divisible by 100 is not");
  assert.equal(isRealIsoDate("2026-02-29"), false);
  assert.equal(isRealIsoDate("2026-04-31"), false);
  assert.equal(isRealIsoDate("2026-12-31"), true);
  assert.equal(isRealIsoDate("2026-01-01"), true);
});

test("isRealIsoDate: rejects wrong shapes and out-of-range parts", () => {
  for (const s of [
    "2026-13-01",
    "2026-00-10",
    "2026-01-00",
    "2026-1-01",
    "2026-01-1",
    "26-01-01",
    "2026/01/01",
    " 2026-01-01",
    "2026-01-01T00:00",
    "",
  ]) {
    assert.equal(isRealIsoDate(s), false, s);
  }
});
