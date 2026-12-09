"use client";

import { useEffect, useRef, useState } from "react";
import type { TrioEvent } from "@/lib/trio";
import type { PlanRequest } from "@/lib/draft";
import { readStream } from "@/lib/stream";
import { readSaved, writeSaved, type SavedPlan } from "@/lib/saved";
import { AGENTS } from "./agents";

/** One plan run against /api/plan: the streamed events, the error line and the derived progress. */
export function usePlanRun() {
  const [events, setEvents] = useState<TrioEvent[]>([]);
  const [error, setError] = useState("");
  const [running, setRunning] = useState(false);
  const [currency, setCurrency] = useState("MYR");
  const [request, setRequest] = useState<PlanRequest | null>(null); // the last run's inputs, for the results strip
  const [stopped, setStopped] = useState(false);
  const busy = useRef(false); // a ref, not state: the dictation handler calls runPlan from an older render
  const controller = useRef<AbortController | null>(null);
  const [saved, setSaved] = useState<SavedPlan | null>(null); // the last finished plan, restored on reload

  // localStorage exists only in the browser: read it after hydration so the prerendered HTML matches.
  // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time sync from an external store
  useEffect(() => setSaved(readSaved()), []);

  const save = (next: SavedPlan | null) => {
    writeSaved(next);
    setSaved(next);
  };
  const setTicks = (ticks: number[]) => saved && save({ ...saved, ticks });
  const clearSaved = () => save(null);

  /** Cancels the run in progress; the server sees the disconnect and stops the agents. */
  function stop() {
    controller.current?.abort();
  }

  async function runPlan(body: PlanRequest) {
    if (busy.current) return;
    busy.current = true;
    setCurrency(body.currency.toUpperCase());
    setRequest(body);
    setEvents([]);
    setError("");
    setStopped(false);
    setRunning(true);
    const ac = new AbortController();
    controller.current = ac;
    try {
      const res = await fetch("/api/plan", {
        method: "POST",
        signal: ac.signal,
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const j: unknown = await res.json().catch(() => null);
        const msg = (j as { error?: unknown } | null)?.error;
        setError(typeof msg === "string" && msg ? msg : `Request failed (${res.status}).`);
        return;
      }
      let reviews = 0;
      const finished = await readStream(res, (ev) => {
        if (ev.type === "error") return setError(ev.error);
        if (ev.type === "review") reviews++;
        if (ev.type === "done")
          save({ result: ev.result, request: body, currency: body.currency.toUpperCase(), rounds: reviews, ticks: [] });
        setEvents((prev) => [...prev, ev]);
      });
      if (!finished) setError("The request ended before the plan finished. Please try again.");
    } catch {
      if (ac.signal.aborted) setStopped(true);
      else setError("Connection lost. Please try again.");
    } finally {
      controller.current = null;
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
  const progress = active
    ? `${AGENTS[active].name} is working.`
    : done
      ? "Your plan is ready."
      : running
        ? "Starting the agents."
        : stopped
          ? "Stopped."
          : "";

  // What the results area shows: this run's plan (saved on "done"), or the saved one whenever no run is in
  // progress, so a stopped or failed run brings the previous plan back instead of hiding it.
  const shown = result || !running ? saved : null;

  return {
    events,
    error,
    running,
    stopped,
    currency,
    request,
    result,
    active,
    rounds,
    progress,
    runPlan,
    stop,
    shown,
    setTicks,
    clearSaved,
  };
}
