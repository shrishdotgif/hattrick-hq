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
  return (
    <span className="inline-flex items-center gap-2">
      {error && <span className="text-xs text-rose-600">{error}</span>}
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label="Send to client"
        title={tip}
        disabled={!canSend || pending}
        onClick={flip}
        className={`group inline-flex items-center gap-2 rounded-full py-1 pl-2.5 pr-1.5 text-xs font-medium ring-1 ring-inset transition disabled:cursor-not-allowed ${
          on ? "bg-amber-50 text-amber-800 ring-amber-300 hover:bg-amber-100/70" : "bg-white text-zinc-700 ring-zinc-200 hover:bg-zinc-50"
        } ${!canSend ? "opacity-60" : ""}`}
      >
        <Send className={`h-3.5 w-3.5 ${on ? "text-amber-600" : "text-zinc-400"}`} />
        {on ? "Visible to client" : "Send to client"}
        <span className={`relative h-4 w-7 shrink-0 rounded-full transition ${on ? "bg-amber-500" : "bg-zinc-300"} ${pending ? "opacity-60" : ""}`}>
          <span className={`absolute top-0.5 left-0.5 h-3 w-3 rounded-full bg-white shadow transition ${on ? "translate-x-3" : ""}`} />
        </span>
      </button>
      <span className="sr-only">{tip}</span>
    </span>
  );
}
