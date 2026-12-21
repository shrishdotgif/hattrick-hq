"use client";

import { useTransition } from "react";
import { setTaskField } from "@/app/actions/tasks";
import { statusesFor, statusMeta } from "@/lib/constants";

const SIGN_OFF = new Set(["internally_approved", "approved", "scheduled", "published"]);

export function StatusSelect({
  taskId,
  status,
  canSignOff = true,
  internal = false,
}: {
  taskId: string;
  status: string;
  canSignOff?: boolean;
  /** Internal tasks use To do, In progress, Internal review and Done. */
  internal?: boolean;
}) {
  const [pending, start] = useTransition();
  const m = statusMeta(status);
  return (
    <span className={`relative inline-flex items-center ${pending ? "opacity-60" : ""}`}>
      <span className={`chip-dot pointer-events-none absolute left-2 ${m.dot}`} />
      <select
        value={status}
        disabled={pending}
        aria-label="Change status"
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          const v = e.target.value;
          start(async () => {
            const r = await setTaskField(taskId, "status", v);
            if (r && "error" in r && r.error) alert(r.error);
          });
        }}
        className={`chip chip-select cursor-pointer border-0 !pl-[18px] outline-none transition hover:brightness-95 ${m.color}`}
      >
        {statusesFor(internal).map((s) => (
          <option key={s.value} value={s.value} disabled={!canSignOff && SIGN_OFF.has(s.value) && s.value !== status} className="bg-white text-zinc-900">
            {s.label}
          </option>
        ))}
      </select>
    </span>
  );
}
