"use client";

import { useRef, useState } from "react";
import type { TrioEvent } from "@/lib/trio";
import type { PlanRequest } from "@/lib/draft";
import { readStream } from "@/lib/stream";
import { AGENTS } from "./agents";

/** One plan run against /api/plan: the streamed events, the error line and the derived progress. */
export function usePlanRun() {
  const [events, setEvents] = useState<TrioEvent[]>([]);
  const [error, setError] = useState("");
  const [running, setRunning] = useState(false);
  const [currency, setCurrency] = useState("MYR");
  const [request, setRequest] = useState<PlanRequest | null>(null); // the last run's inputs, for the results strip
  const busy = useRef(false); // a ref, not state: the dictation handler calls runPlan from an older render

  async function runPlan(body: PlanRequest) {
    if (busy.current) return;
    busy.current = true;
    setCurrency(body.currency.toUpperCase());
    setRequest(body);
    setEvents([]);
    setError("");
    setRunning(true);
    try {
      const res = await fetch("/api/plan", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const j: unknown = await res.json().catch(() => null);
        const msg = (j as { error?: unknown } | null)?.error;
        setError(typeof msg === "string" && msg ? msg : `Request failed (${res.status}).`);
        return;
      }
      const finished = await readStream(res, (ev) => (ev.type === "error" ? setError(ev.error) : setEvents((prev) => [...prev, ev])));
      if (!finished) setError("The request ended before the plan finished. Please try again.");
    } catch {
      setError("Connection lost. Please try again.");
    } finally {
      busy.current = false;
      setRunning(false);
    }
  }

  const done = events.find((e) => e.type === "done");
  const lastStatus = [...events].reverse().find((e) => e.type === "status");
  const result = done?.type === "done" ? done.result : undefined;
  const active = running && lastStatus?.type === "status" ? lastStatus.agent : undefined;
  const rounds = events.filter((e) => e.type === "review").length;
  // One short line for screen readers; the growing timeline itself is not a live region.
  const progress = active ? `${AGENTS[active].name} is working.` : done ? "Your plan is ready." : running ? "Starting the agents." : "";

  return { events, error, running, currency, request, result, active, rounds, progress, runPlan };
}
