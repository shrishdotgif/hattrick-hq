"use client";

import { useTransition } from "react";
import { Check, RotateCcw } from "lucide-react";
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
    <div className="flex w-full gap-2 sm:w-auto [&>button]:flex-1 sm:[&>button]:flex-none">
      {status !== "changes_requested" && (
        <button disabled={pending} onClick={() => decide("changes_requested")} className="btn-danger">
          <RotateCcw className="h-4 w-4" /> Request changes
        </button>
      )}
      {status !== "approved" && (
        <button
          disabled={pending}
          onClick={() => decide("approved")}
          className="btn-success"
        >
          <Check className="h-4 w-4" /> Approve post
        </button>
      )}
    </div>
  );
}
