import { test } from "node:test";
import assert from "node:assert/strict";
import { parseTime, escapeText, foldLine, scheduleToIcs } from "./ics.ts";
import type { Plan } from "./schemas.ts";

const plan = (schedule: Plan["schedule"]): Plan => ({ schedule, budget: [], checklist: [] });
const NOW = new Date(Date.UTC(2030, 0, 2, 3, 4, 5));

test("parseTime: 24-hour and am/pm forms", () => {
  assert.equal(parseTime("09:30"), 570);
  assert.equal(parseTime("21:00"), 1260);
  assert.equal(parseTime("9:30 am"), 570);
  assert.equal(parseTime("12 pm"), 720);
  assert.equal(parseTime("12:15 AM"), 15);
  assert.equal(parseTime("7pm"), 1140);
  assert.equal(parseTime("7.45 p.m."), 1185);
});

test("parseTime: rejects non-times", () => {
  for (const s of ["", "noon", "25:00", "10:75", "13 pm", "9", "TBD"]) assert.equal(parseTime(s), null, s);
});

test("escapeText: commas, semicolons, backslashes and newlines", () => {
  assert.equal(escapeText("a,b;c\\d\ne\r\nf"), "a\\,b\\;c\\\\d\\ne\\nf");
});

test("foldLine: no line over 75 octets, continuation starts with a space", () => {
  const folded = foldLine("SUMMARY:" + "é".repeat(100));
  const parts = folded.split("\r\n");
  assert.ok(parts.length > 1);
  for (const p of parts) assert.ok(new TextEncoder().encode(p).length <= 75);
  assert.ok(parts.slice(1).every((p) => p.startsWith(" ")));
  assert.equal(parts.map((p, i) => (i ? p.slice(1) : p)).join(""), "SUMMARY:" + "é".repeat(100));
  assert.equal(foldLine("short"), "short");
});

test("scheduleToIcs: CRLF lines, floating times, UID and DTSTAMP, escaped summary", () => {
  const ics = scheduleToIcs(
    plan([
      { start: "09:00", end: "10:30", activity: "Welcome, coffee; intro", owner: "Ana" },
      { start: "TBD", end: "later", activity: "skipped" },
      { start: "11 pm", end: "1 am", activity: "After party", owner: null },
    ]),
    { date: "2030-05-01", title: "Fest", now: NOW },
  );
  assert.ok(ics.endsWith("\r\n"));
  assert.ok(!/[^\r]\n/.test(ics), "every newline is CRLF");
  const lines = ics.split("\r\n");
  assert.equal(lines[0], "BEGIN:VCALENDAR");
  assert.ok(lines.includes("VERSION:2.0"));
  assert.equal(lines.filter((l) => l === "BEGIN:VEVENT").length, 2);
  assert.ok(lines.includes("DTSTART:20300501T090000"));
  assert.ok(lines.includes("DTEND:20300501T103000"));
  assert.ok(lines.includes("SUMMARY:Fest: Welcome\\, coffee\\; intro"));
  assert.ok(lines.includes("DESCRIPTION:Owner: Ana"));
  assert.ok(lines.includes("DTSTART:20300501T230000"));
  assert.ok(lines.includes("DTEND:20300502T010000"), "rolls past midnight");
  assert.ok(lines.includes("DTSTAMP:20300102T030405Z"));
  const uids = lines.filter((l) => l.startsWith("UID:"));
  assert.equal(new Set(uids).size, 2);
  assert.ok(!ics.includes("skipped"));
  assert.equal(lines.at(-2), "END:VCALENDAR");
});

test("scheduleToIcs: month-end rollover", () => {
  const ics = scheduleToIcs(plan([{ start: "22:00", end: "02:00", activity: "x" }]), {
    date: "2030-12-31",
    title: "NYE",
    now: NOW,
  });
  assert.ok(ics.includes("DTEND:20310101T020000"));
});

test("escapeText: output contains literal backslashes", () => {
  assert.equal(escapeText(";"), String.raw`\;`);
  assert.equal(escapeText(","), String.raw`\,`);
  assert.equal(escapeText("\\"), String.raw`\\`);
});

test("scheduleToIcs: zero-length slots are skipped, not 24-hour events", () => {
  const ics = scheduleToIcs(
    plan([
      { start: "10:00", end: "10:00", activity: "Photo" },
      { start: "11:00", end: "12:00", activity: "Lunch" },
    ]),
    { date: "2030-05-01", title: "Fest", now: NOW, uid: "u" },
  );
  assert.equal(ics.split("\r\n").filter((l) => l === "BEGIN:VEVENT").length, 1);
  assert.ok(!ics.includes("Photo"));
  assert.ok(!ics.includes("DTEND:20300502T100000"));
});

test("scheduleToIcs: UIDs use the injected id and differ across exports by default", () => {
  const p = plan([{ start: "09:00", end: "10:00", activity: "x" }]);
  const fixed = scheduleToIcs(p, { date: "2030-05-01", title: "T", now: NOW, uid: "abc" });
  assert.ok(fixed.split("\r\n").includes("UID:abc-0@agent-trio"));
  const uid = (ics: string) => ics.split("\r\n").find((l) => l.startsWith("UID:"));
  const a = uid(scheduleToIcs(p, { date: "2030-05-01", title: "T", now: NOW }));
  const b = uid(scheduleToIcs(p, { date: "2030-05-01", title: "T", now: NOW }));
  assert.ok(a && b);
  assert.notEqual(a, b);
});
