"use client";

import { useState, useTransition, type ReactNode } from "react";
import { Pencil, Type } from "lucide-react";
import { clientUpdateCaption, updateTask } from "@/app/actions/tasks";

const MAX = 5000;

/**
 * Copy + caption on a task. The team edits it with "Edit task details"; a client edits it on
 * their post until it's scheduled. Every saved change lands in the caption history.
 */
export function CaptionCard({
  taskId,
  caption,
  canEdit,
  as = "team",
  title = "Copy + caption",
  hint,
  history,
}: {
  taskId: string;
  caption: string | null;
  canEdit: boolean;
  as?: "team" | "client";
  title?: string;
  hint?: string;
  history?: ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(caption ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const open = () => {
    setText(caption ?? "");
    setError(null);
    setEditing(true);
  };
  const save = () =>
    start(async () => {
      let r: { error?: string } | { ok: boolean };
      if (as === "client") r = await clientUpdateCaption(taskId, text);
      else {
        const f = new FormData();
        f.set("caption", text);
        r = await updateTask(taskId, f);
      }
      if ("error" in r && r.error) setError(r.error);
      else setEditing(false);
    });

  return (
    <section className="card">
      <div className="card-header">
        <h2 className="card-title">
          <Type /> {title}
        </h2>
        <div className="flex items-center gap-1">
          {history}
          {canEdit && !editing && (
            <button type="button" onClick={open} className="btn-ghost text-xs">
              <Pencil className="h-3.5 w-3.5" /> {caption ? "Edit" : "Add"}
            </button>
          )}
        </div>
      </div>
      <div className="px-5 py-4">
        {editing ? (
          <div className="space-y-2">
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={Math.min(14, Math.max(5, text.split("\n").length + 1))}
              maxLength={MAX}
              autoFocus
              className="input text-[15px] leading-relaxed"
              aria-label={title}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) save();
                if (e.key === "Escape") setEditing(false);
              }}
            />
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="btn !py-1.5" disabled={pending || text === (caption ?? "")} onClick={save}>
                {pending ? "Saving…" : "Save"}
              </button>
              <button type="button" className="btn-ghost" disabled={pending} onClick={() => setEditing(false)}>
                Cancel
              </button>
              <span className="ml-auto text-xs text-zinc-400 tabular-nums">
                {text.length.toLocaleString()} / {MAX.toLocaleString()}
              </span>
            </div>
            {hint && <p className="text-xs text-zinc-500">{hint}</p>}
            {error && <p className="text-xs text-rose-600">{error}</p>}
          </div>
        ) : caption ? (
          <p className="whitespace-pre-wrap text-[15px] leading-relaxed text-zinc-800">{caption}</p>
        ) : canEdit ? (
          <button type="button" onClick={open} className="w-full rounded-lg border border-dashed border-zinc-300 bg-zinc-50/60 px-4 py-3 text-left text-sm text-zinc-500 transition hover:border-zinc-400 hover:text-zinc-700">
            Write the copy and caption for this post…
          </button>
        ) : (
          <p className="text-sm text-zinc-400">No caption yet.</p>
        )}
      </div>
    </section>
  );
}
