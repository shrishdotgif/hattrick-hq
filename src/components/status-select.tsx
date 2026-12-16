"use client";

import { useTransition } from "react";
import { setTaskField } from "@/app/actions/tasks";
import { STATUSES, statusMeta } from "@/lib/constants";

const SIGN_OFF = new Set(["approved", "scheduled", "published"]);

export function StatusSelect({ taskId, status, canSignOff = true }: { taskId: string; status: string; canSignOff?: boolean }) {
  const [pending, start] = useTransition();
  return (
    <select
      value={status}
      disabled={pending}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => {
        const v = e.target.value;
        start(async () => {
          const r = await setTaskField(taskId, "status", v);
          if (r && "error" in r && r.error) alert(r.error);
        });
      }}
      className={`chip chip-select cursor-pointer border-0 outline-none ${statusMeta(status).color}`}
    >
      {STATUSES.map((s) => (
        <option key={s.value} value={s.value} disabled={!canSignOff && SIGN_OFF.has(s.value) && s.value !== status} className="bg-white text-zinc-900">
          {s.label}
        </option>
      ))}
    </select>
  );
}
