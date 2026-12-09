import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeDraft, draftToRequest } from "./draft.ts";

const form = (values: Record<string, string>) => (name: string) => values[name]?.trim() || null;

test("mergeDraft: heard values win, typed values fill the gaps", () => {
  const typed = form({
    eventType: "Wedding",
    date: "2030-05-01",
    budget: "9000",
    currency: "USD",
    guests: "80",
    notes: "garden",
  });
  const merged = mergeDraft({ eventType: "Fest", budget: 5000, notes: null }, typed);
  assert.deepEqual(merged, {
    eventType: "Fest",
    date: "2030-05-01",
    budget: 5000,
    currency: "USD",
    guests: 80,
    notes: "garden",
  });
});

test("mergeDraft: blank or non-numeric typed numbers become null", () => {
  const merged = mergeDraft({}, form({ budget: "", guests: "abc" }));
  assert.deepEqual(merged, { eventType: null, date: null, budget: null, currency: null, guests: null, notes: null });
});

test("draftToRequest: null while a required field is missing", () => {
  assert.equal(draftToRequest({ eventType: "Fest", date: "2030-01-01", budget: 100 }), null);
  assert.equal(draftToRequest({}), null);
});

test("draftToRequest: complete draft with defaults for currency and notes", () => {
  assert.deepEqual(
    draftToRequest({ eventType: "Fest", date: "2030-01-01", budget: 100, guests: 10, currency: null, notes: null }),
    {
      eventType: "Fest",
      date: "2030-01-01",
      budget: 100,
      currency: "MYR",
      guests: 10,
      notes: "",
    },
  );
});
