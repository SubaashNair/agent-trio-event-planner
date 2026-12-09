// Small shared helpers with no dependencies, so `node --test` can import them directly.

/** A whole number above zero from an env var, else the fallback. Blank, "0", "abc" all fall back. */
export function positiveInt(raw: string | undefined, fallback: number): number {
  const n = Number(raw?.trim() || NaN);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}

/** YYYY-MM-DD that exists on the calendar (rejects 2026-02-31). */
export function isRealIsoDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}
