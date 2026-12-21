"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { Pencil, Type } from "lucide-react";
import { clientUpdateCaption, updateTask } from "@/app/actions/tasks";
import { useAutoSave, type SaveResult } from "@/lib/use-auto-save";
import { SaveIndicator } from "./save-indicator";

const MAX = 5000;

/**
 * Copy + caption on a task. The team edits it with "Edit task details"; a client edits it on
 * their post until it's scheduled. Every saved change lands in the caption history.
 *
 * The team's edits save themselves after a pause in typing and when they click away, so the
 * history gets one version per pause rather than one per keystroke. A client still presses Save.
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
  const auto = as === "team";
  // What's on screen when not editing: the caption as last saved here, until the page catches up.
  const [shown, setShown] = useState(caption);
  const [seen, setSeen] = useState(caption);
  if (caption !== seen) {
    setSeen(caption);
    setShown(caption);
  }
  // The last caption this card saved, so a second save straight after the first sends nothing.
  const lastSaved = useRef(caption ?? "");
  useEffect(() => {
    lastSaved.current = caption ?? "";
  }, [caption]);
  const saver = useAutoSave(async (): Promise<SaveResult> => {
    const body = text.trim();
    if (body === lastSaved.current) return { skipped: true };
    const f = new FormData();
    f.set("caption", body);
    const r = await updateTask(taskId, f);
    if ("error" in r && r.error) return { error: r.error };
    lastSaved.current = body;
    setShown(body || null);
  }, 2500);

  const open = () => {
    setText(shown ?? "");
    setError(null);
    setEditing(true);
  };
  // Saves anything left and closes; stays open if the save fails so nothing is lost.
  const done = async () => {
    if (await saver.flush()) setEditing(false);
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
              <Pencil className="h-3.5 w-3.5" /> {shown ? "Edit" : "Add"}
            </button>
          )}
        </div>
      </div>
      <div className="px-5 py-4">
        {editing ? (
          <div className="space-y-2">
            <textarea
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                if (auto) saver.schedule();
              }}
              onBlur={() => auto && saver.busy() && void saver.flush()}
              rows={Math.min(14, Math.max(5, text.split("\n").length + 1))}
              maxLength={MAX}
              autoFocus
              className="input text-[15px] leading-relaxed"
              aria-label={title}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void (auto ? done : save)();
                if (e.key === "Escape") void (auto ? done : () => setEditing(false))();
              }}
            />
            <div className="flex flex-wrap items-center gap-2">
              {auto ? (
                <>
                  <button type="button" className="btn !py-1.5" onClick={() => void done()}>
                    Done
                  </button>
                  <SaveIndicator state={saver.state} error={saver.error} onRetry={() => void saver.flush()} />
                </>
              ) : (
                <>
              <button type="button" className="btn !py-1.5" disabled={pending || text === (caption ?? "")} onClick={save}>
                {pending ? "Saving…" : "Save"}
              </button>
              <button type="button" className="btn-ghost" disabled={pending} onClick={() => setEditing(false)}>
                Cancel
              </button>
                </>
              )}
              <span className="ml-auto text-xs text-zinc-400 tabular-nums">
                {text.length.toLocaleString()} / {MAX.toLocaleString()}
              </span>
            </div>
            {hint && <p className="text-xs text-zinc-500">{hint}</p>}
            {error && <p className="text-xs text-rose-600">{error}</p>}
          </div>
        ) : shown ? (
          <p className="whitespace-pre-wrap text-[15px] leading-relaxed text-zinc-800">{shown}</p>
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
