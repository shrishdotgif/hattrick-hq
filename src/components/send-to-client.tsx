"use client";

import { useState, useTransition } from "react";
import { Send } from "lucide-react";
import { updateTask } from "@/app/actions/tasks";

const HELP =
  "Shows this post, its caption, deliverables and the client board in the client\u2019s portal. Client files, attachments and links stay internal.";

/** The Send to client switch at the top of a task. It saves the moment it's flipped. */
export function SendToClientToggle({ taskId, visible, canSend }: { taskId: string; visible: boolean; canSend: boolean }) {
  const [on, setOn] = useState(visible);
  const [seen, setSeen] = useState(visible);
  if (visible !== seen) {
    setSeen(visible);
    setOn(visible);
  }
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function flip() {
    const next = !on;
    setOn(next);
    setError(null);
    start(async () => {
      const f = new FormData();
      f.set("client_visible_present", "1");
      if (next) f.set("client_visible", "on");
      const r = await updateTask(taskId, f);
      if (r && "error" in r && r.error) {
        setOn(!next);
        setError(r.error);
      }
    });
  }

  const tip = canSend ? HELP : "Your role can\u2019t send posts to the client. Ask someone who can.";
  // Phones have no hover, so the short explanation is written out there; wider screens keep a compact pill with a tooltip.
  const line = !canSend
    ? "Your role can\u2019t send posts to the client."
    : on
      ? "The client can see this post in their portal."
      : "Shares the post, caption and deliverables in their portal.";
  return (
    <div className="w-full sm:w-auto">
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label="Send to client"
        title={tip}
        disabled={!canSend || pending}
        onClick={flip}
        className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left ring-1 ring-inset transition disabled:cursor-not-allowed sm:inline-flex sm:w-auto sm:gap-2 sm:rounded-full sm:py-1 sm:pr-1.5 sm:pl-2.5 ${
          on ? "bg-amber-50 text-amber-800 ring-amber-300 hover:bg-amber-100/70" : "bg-white text-zinc-700 ring-zinc-200 hover:bg-zinc-50"
        } ${!canSend ? "opacity-60" : ""}`}
      >
        <span
          className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg sm:h-auto sm:w-auto sm:bg-transparent ${on ? "bg-amber-100 text-amber-600" : "bg-zinc-100 text-zinc-500 sm:text-zinc-400"}`}
        >
          <Send className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold sm:text-xs sm:font-medium">{on ? "Visible to client" : "Send to client"}</span>
          <span className={`block text-xs sm:hidden ${on ? "text-amber-700/80" : "text-zinc-500"}`}>{line}</span>
        </span>
        <span className={`relative h-6 w-11 shrink-0 rounded-full transition sm:h-4 sm:w-7 ${on ? "bg-amber-500" : "bg-zinc-300"} ${pending ? "opacity-60" : ""}`}>
          <span
            className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition sm:h-3 sm:w-3 ${on ? "translate-x-5 sm:translate-x-3" : ""}`}
          />
        </span>
      </button>
      <span className="sr-only">{tip}</span>
      {error && <p className="mt-1 text-xs text-rose-600">{error}</p>}
    </div>
  );
}
