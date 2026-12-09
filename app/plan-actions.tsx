"use client";

import type { Plan } from "@/lib/schemas";
import type { PlanRequest } from "@/lib/draft";
import { scheduleToIcs } from "@/lib/ics";

interface PlanActionsProps {
  plan: Plan;
  request: PlanRequest;
  onClear: () => void;
}

/** Print, calendar export and forgetting the saved plan. Hidden when printing. */
export function PlanActions({ plan, request, onClear }: PlanActionsProps) {
  const downloadIcs = () => {
    const ics = scheduleToIcs(plan, { date: request.date, title: request.eventType });
    const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${request.eventType.replace(/[^\w-]+/g, "-").toLowerCase() || "event"}-${request.date}.ics`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  };
  return (
    <div className="print-hide flex flex-wrap items-center gap-3">
      <button type="button" onClick={() => window.print()} className="btn">
        Print
      </button>
      <button type="button" onClick={downloadIcs} className="btn">
        Add schedule to calendar (.ics)
      </button>
      <button type="button" onClick={onClear} className="btn">
        Clear saved plan
      </button>
    </div>
  );
}
