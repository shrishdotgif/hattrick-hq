"use client";

import { useTransition } from "react";
import { clientDecideTask } from "@/app/actions/tasks";

/** Approve / request changes buttons on a client's post. With preview, they show but do nothing. */
export function ClientDecision({ taskId, status, preview = false }: { taskId: string; status: string; preview?: boolean }) {
  const [pending, start] = useTransition();
  const decide = (d: "approved" | "changes_requested") =>
    start(async () => {
      const r = await clientDecideTask(taskId, d);
      if (r && "error" in r && r.error) alert(r.error);
    });
  if (["scheduled", "published"].includes(status)) return null;
  return (
    <div className="flex gap-2" title={preview ? "Preview only: the client sees these buttons" : undefined}>
      {status !== "changes_requested" && (
        <button disabled={pending || preview} onClick={() => decide("changes_requested")} className="btn-danger">
          Request changes
        </button>
      )}
      {status !== "approved" && (
        <button
          disabled={pending || preview}
          onClick={() => decide("approved")}
          className="inline-flex items-center rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          ✓ Approve post
        </button>
      )}
    </div>
  );
}
