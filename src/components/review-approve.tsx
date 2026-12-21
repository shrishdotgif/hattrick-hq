"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { reviewDecide, type ReviewKind } from "@/app/actions/reviews";

/** Approve straight from the Review tray. */
export function ReviewApproveButton({ kind, id, compact }: { kind: ReviewKind; id: string; compact?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="relative inline-flex">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setError(null);
            const r = await reviewDecide(kind, id, "approved");
            if ("error" in r && r.error) setError(r.error);
            else router.refresh();
          })
        }
        className={`btn !bg-emerald-600 !ring-emerald-700/50 hover:!bg-emerald-700 ${compact ? "w-full" : "btn-sm"}`}
      >
        <Check className="h-4 w-4" /> {pending ? "Approving…" : "Approve"}
      </button>
      {error && (
        <span role="alert" className="absolute right-0 top-full z-10 mt-1 w-56 rounded-lg bg-rose-50 px-2 py-1 text-xs text-rose-700 shadow-pop ring-1 ring-rose-600/15">
          {error}
        </span>
      )}
    </span>
  );
}
