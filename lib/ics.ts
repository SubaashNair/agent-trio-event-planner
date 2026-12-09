// Plan schedule -> iCalendar (RFC 5545). Pure, so node --test covers it.
import type { Plan } from "./schemas";

/** "09:30", "9:30 am", "9am", "21:00" -> minutes after midnight; null if it is not a clock time. */
export function parseTime(s: string): number | null {
  const m = /^\s*(\d{1,2})(?:[:.](\d{2}))?\s*([ap])?\.?\s*m?\.?\s*$/i.exec(s);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  const ap = m[3]?.toLowerCase();
  if (min > 59 || (ap ? h < 1 || h > 12 : h > 23)) return null;
  if (!ap && m[2] === undefined) return null; // a bare number is not a time
  if (ap === "p" && h < 12) h += 12;
  if (ap === "a" && h === 12) h = 0;
  return h * 60 + min;
}

/** TEXT value escaping: backslash, semicolon, comma and newlines (RFC 5545 3.3.11). */
export function escapeText(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** Folds a content line at 75 octets, continuation lines start with one space (RFC 5545 3.1). */
export function foldLine(line: string): string {
  const enc = new TextEncoder();
  const out: string[] = [];
  let cur = "";
  let bytes = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (bytes + n > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = "";
      bytes = 0;
    }
    cur += ch;
    bytes += n;
  }
  out.push(cur);
  return out.join("\r\n ");
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Floating local date-time (no Z, no TZID): YYYYMMDDTHHMMSS for date + minutes, rolling past midnight. */
function localStamp(isoDate: string, minutes: number): string {
  const [y, mo, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, mo - 1, d, 0, minutes));
  return `${dt.getUTCFullYear()}${pad(dt.getUTCMonth() + 1)}${pad(dt.getUTCDate())}T${pad(dt.getUTCHours())}${pad(dt.getUTCMinutes())}00`;
}

const utcStamp = (d: Date) =>
  d
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");

interface IcsOptions {
  date: string; // YYYY-MM-DD, the event day
  title: string; // event type, prefixed to each slot's summary
  now?: Date; // DTSTAMP; injectable for tests
}

/** One VEVENT per schedule slot with readable start/end times; slots without clock times are skipped. */
export function scheduleToIcs(plan: Plan, { date, title, now = new Date() }: IcsOptions): string {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Agent Trio//Event Planner//EN", "CALSCALE:GREGORIAN"];
  plan.schedule.forEach((s, i) => {
    const start = parseTime(s.start);
    let end = parseTime(s.end);
    if (start === null || end === null) return;
    if (end <= start) end += 24 * 60; // runs past midnight
    lines.push(
      "BEGIN:VEVENT",
      `UID:${date}-${i}-${start}@agent-trio`,
      `DTSTAMP:${utcStamp(now)}`,
      `DTSTART:${localStamp(date, start)}`,
      `DTEND:${localStamp(date, end)}`,
      `SUMMARY:${escapeText(`${title}: ${s.activity}`)}`,
      ...(s.owner ? [`DESCRIPTION:${escapeText(`Owner: ${s.owner}`)}`] : []),
      "END:VEVENT",
    );
  });
  lines.push("END:VCALENDAR");
  return lines.map(foldLine).join("\r\n") + "\r\n";
}
