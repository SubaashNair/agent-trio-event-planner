// The last plan and its checklist ticks, kept in localStorage. Safe during SSR and with corrupt data.
import type { TrioResult } from "./trio";
import type { PlanRequest } from "./draft";
import { Plan, Review } from "./schemas.ts";

export const SAVED_KEY = "agent-trio:last-plan";

export interface SavedPlan {
  result: TrioResult;
  request: PlanRequest;
  currency: string;
  rounds: number;
  ticks: number[];
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/** The saved plan from its JSON, or null for anything missing, malformed or the wrong shape. */
export function parseSaved(raw: string | null): SavedPlan | null {
  if (!raw) return null;
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObj(v) || !isObj(v.result) || !isObj(v.request) || typeof v.currency !== "string") return null;
  const { plan, review, warnings } = v.result;
  if (!isObj(v.result.steps) || !Array.isArray(warnings) || !warnings.every((w) => typeof w === "string")) return null;
  // Same schemas as the agents' output: every schedule/budget/checklist entry and review field is checked.
  if (!Plan.safeParse(plan).success || !Review.safeParse(review).success) return null;
  const ticks = Array.isArray(v.ticks) ? v.ticks.filter((t): t is number => Number.isInteger(t)) : [];
  const rounds = typeof v.rounds === "number" ? v.rounds : 0;
  return { ...(v as unknown as SavedPlan), rounds, ticks };
}

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const browserStore = (): Store | null => {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null; // storage disabled (privacy mode, blocked cookies)
  }
};

export function readSaved(store: Store | null = browserStore()): SavedPlan | null {
  try {
    return parseSaved(store?.getItem(SAVED_KEY) ?? null);
  } catch {
    return null;
  }
}

/** Saves, or clears with null. Quota and disabled-storage errors are ignored: saving is a convenience. */
export function writeSaved(plan: SavedPlan | null, store: Store | null = browserStore()): void {
  try {
    if (plan) store?.setItem(SAVED_KEY, JSON.stringify(plan));
    else store?.removeItem(SAVED_KEY);
  } catch {
    /* ignore */
  }
}
