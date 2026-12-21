"use client";

import { useEffect, useState } from "react";
import { CornerUpLeft, X } from "lucide-react";

/**
 * "Request changes" in the Review panel doesn't have its own note box: it puts the cursor in the
 * task's comment box. Posting that comment sends the task back. The panel and the comment box
 * talk through this window event.
 */
const EVENT = "hq:request-changes";

export function startRequestChanges(taskId: string) {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { taskId } }));
}

/** True while the comment box for this task is in "request changes" mode. */
export function useRequestChanges(taskId: string) {
  const [active, setActive] = useState(false);
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    const on = (e: Event) => {
      if ((e as CustomEvent<{ taskId: string }>).detail?.taskId !== taskId) return;
      setActive(true);
      setNonce((n) => n + 1);
    };
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, [taskId]);
  return { active, nonce, cancel: () => setActive(false) };
}

/** Shown above the comment box in "request changes" mode. */
export function RequestChangesBanner({ onCancel }: { onCancel: () => void }) {
  return (
    <div className="mb-2 flex items-center gap-2 rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800 ring-1 ring-rose-600/15 ring-inset">
      <CornerUpLeft className="h-3.5 w-3.5 shrink-0" />
      <span className="flex-1">Say what needs to change. Posting this comment sends the task back with changes requested.</span>
      <button type="button" onClick={onCancel} className="rounded p-0.5 hover:bg-rose-100" aria-label="Cancel request changes">
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
