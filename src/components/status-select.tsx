"use client";

import { useTransition } from "react";
import { setTaskField } from "@/app/actions/tasks";
import { STATUSES, statusMeta } from "@/lib/constants";

export function StatusSelect({ taskId, status }: { taskId: string; status: string }) {
  const [pending, start] = useTransition();
  const m = statusMeta(status);
  return (
    <span className={`chip relative cursor-pointer pr-1.5 transition hover:brightness-95 ${m.color} ${pending ? "opacity-60" : ""}`}>
      <span className={`chip-dot ${m.dot}`} />
      {m.label}
      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="opacity-50" aria-hidden>
        <path d="m6 9 6 6 6-6" />
      </svg>
      <select
        value={status}
        disabled={pending}
        aria-label="Change status"
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          const v = e.target.value;
          start(async () => void (await setTaskField(taskId, "status", v)));
        }}
        className="absolute inset-0 cursor-pointer appearance-none opacity-0"
      >
        {STATUSES.map((s) => (
          <option key={s.value} value={s.value}>
            {s.label}
          </option>
        ))}
      </select>
    </span>
  );
}
