"use client";

import { useEffect, useState } from "react";

/**
 * After a reviewer sends a task back, the Review panel offers "Add a note", which puts the cursor
 * in the task's comment box. The note is optional: the task has already gone back. The panel and
 * the comment box talk through this window event.
 */
const EVENT = "hq:add-review-note";

export function startReviewNote(taskId: string) {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { taskId } }));
}

/** Goes up by one each time "Add a note" is clicked for this task. 0 until then. */
export function useReviewNote(taskId: string) {
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    const on = (e: Event) => {
      if ((e as CustomEvent<{ taskId: string }>).detail?.taskId === taskId) setNonce((n) => n + 1);
    };
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, [taskId]);
  return nonce;
}
