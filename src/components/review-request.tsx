"use client";

import { useEffect, useState } from "react";

/**
 * "Request changes" in the Review panel doesn't have its own note box: it puts the cursor in the
 * task's comment box. Posting that comment sends the task back. The panel and the comment box
 * talk through this window event.
 */
const EVENT = "hq:request-changes";

export function startRequestChanges(taskId: string) {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { taskId } }));
}

/**
 * Comment box state for this task. `shown`: Request changes was clicked, so the box offers the
 * "Send back with changes" tick. `active`: the tick is on, so posting sends the task back.
 */
export function useRequestChanges(taskId: string) {
  const [shown, setShown] = useState(false);
  const [active, setActive] = useState(false);
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    const on = (e: Event) => {
      if ((e as CustomEvent<{ taskId: string }>).detail?.taskId !== taskId) return;
      setShown(true);
      setActive(true);
      setNonce((n) => n + 1);
    };
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, [taskId]);
  return {
    shown,
    active: shown && active,
    nonce,
    setActive,
    /** After the task was sent back: back to a plain comment box. */
    done: () => {
      setShown(false);
      setActive(false);
    },
  };
}

/** The tick beside the comment button: posting the comment also sends the task back. */
export function SendBackTick({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-zinc-700 select-none">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-3.5 w-3.5 rounded border-zinc-300 accent-rose-600" />
      Send back with changes
    </label>
  );
}
