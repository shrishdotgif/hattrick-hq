"use client";

import { useTransition } from "react";
import { setTaskField } from "@/app/actions/tasks";
import { STATUSES, statusMeta } from "@/lib/constants";

export function StatusSelect({ taskId, status }: { taskId: string; status: string }) {
  const [pending, start] = useTransition();
  return (
    <select
      value={status}
      disabled={pending}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => {
        const v = e.target.value;
        start(async () => void (await setTaskField(taskId, "status", v)));
      }}
      className={`chip cursor-pointer appearance-none border-0 pr-2 outline-none ${statusMeta(status).color}`}
    >
      {STATUSES.map((s) => (
        <option key={s.value} value={s.value} className="bg-white text-zinc-900">
          {s.label}
        </option>
      ))}
    </select>
  );
}
