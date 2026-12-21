"use client";

import { useWorkflow } from "./workflow-provider";

/** forClient: the client portal, where "Client approved" is just "Approved". */
export function StatusBadge({ status, forClient = false }: { status: string; forClient?: boolean }) {
  const m = useWorkflow().statusMeta(status);
  return (
    <span className={`chip ${m.color}`}>
      <span className={`chip-dot ${m.dot}`} />
      {forClient && status === "approved" && m.label === "Client approved" ? "Approved" : m.label}
    </span>
  );
}

/** Signal-strength style bars, so priority reads at a glance without relying on colour alone. */
export function PriorityBars({ bars, className = "" }: { bars: number; className?: string }) {
  return (
    <span className={`inline-flex h-2.5 items-end gap-[2px] ${className}`} aria-hidden>
      {[1, 2, 3, 4].map((i) => (
        <span key={i} className={`w-[3px] rounded-[1px] ${i <= bars ? "bg-current" : "bg-current opacity-20"}`} style={{ height: `${25 * i}%` }} />
      ))}
    </span>
  );
}

export function PriorityBadge({ priority }: { priority: string }) {
  const m = useWorkflow().priorityMeta(priority);
  return (
    <span className={`chip ${m.color}`}>
      <PriorityBars bars={m.bars} />
      {m.label}
    </span>
  );
}
