"use client";

import { useTransition } from "react";
import { clientDecideTask } from "@/app/actions/tasks";

export function ClientDecision({ taskId, status }: { taskId: string; status: string }) {
  const [pending, start] = useTransition();
  const decide = (d: "approved" | "changes_requested") =>
    start(async () => {
      const r = await clientDecideTask(taskId, d);
      if (r && "error" in r && r.error) alert(r.error);
    });
  if (["scheduled", "published"].includes(status)) return null;
  return (
    <div className="flex gap-2">
      {status !== "changes_requested" && (
        <button disabled={pending} onClick={() => decide("changes_requested")} className="btn-danger">
          Request changes
        </button>
      )}
      {status !== "approved" && (
        <button
          disabled={pending}
          onClick={() => decide("approved")}
          className="inline-flex items-center rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          ✓ Approve post
        </button>
      )}
    </div>
  );
}
