"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Check, CopyPlus, Ellipsis, Link2 } from "lucide-react";
import { duplicateTask } from "@/app/actions/tasks";
import { duplicateOpsTask } from "@/app/actions/ops";

type Kind = "task" | "ops";

const pathOf = (kind: Kind, id: string) => (kind === "ops" ? `/internal/${id}` : `/tasks/${id}`);

/** Copies the task, then opens the copy so it can be renamed or adjusted. */
function useDuplicate(kind: Kind, id: string) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  function run() {
    setError(null);
    start(async () => {
      const res = kind === "ops" ? await duplicateOpsTask(id) : await duplicateTask(id);
      if ("error" in res) return setError(res.error);
      if (res.id) router.push(pathOf(kind, res.id));
    });
  }
  return { run, pending, error };
}

/** "Duplicate" for a task page's header. */
export function DuplicateTaskButton({ kind, id, className = "btn-ghost text-xs" }: { kind: Kind; id: string; className?: string }) {
  const { run, pending, error } = useDuplicate(kind, id);
  return (
    <>
      <button
        type="button"
        onClick={run}
        disabled={pending}
        className={className}
        title="Make a copy of this task with the same details, people and dates"
      >
        <CopyPlus className="h-3.5 w-3.5" /> {pending ? "Duplicating…" : "Duplicate"}
      </button>
      {error && <span className="text-xs text-rose-600">{error}</span>}
    </>
  );
}

/** The ⋯ menu on a task in a list or board: Duplicate and Copy link. */
export function TaskRowMenu({ kind, id, title, canDuplicate = true }: { kind: Kind; id: string; title: string; canDuplicate?: boolean }) {
  const [open, setOpen] = useState(false);
  // Fixed to the screen, so lists and tables that clip their overflow can't cut the menu off.
  const [at, setAt] = useState<{ top: number; right: number }>({ top: 0, right: 0 });
  const [copied, setCopied] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const { run, pending, error } = useDuplicate(kind, id);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const close = () => setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  async function copyLink() {
    const url = window.location.origin + pathOf(kind, id);
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      window.prompt("Copy this link:", url);
      setOpen(false);
      return;
    }
    setCopied(true);
    setTimeout(() => {
      setCopied(false);
      setOpen(false);
    }, 900);
  }

  const item = "flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm text-zinc-700 transition hover:bg-zinc-100 disabled:opacity-60";
  return (
    <div ref={box} className="relative z-10 inline-flex">
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          const r = e.currentTarget.getBoundingClientRect();
          // Open upwards near the bottom of the screen.
          const up = r.bottom + 110 > window.innerHeight;
          setAt({ top: up ? r.top - 4 - 92 : r.bottom + 4, right: window.innerWidth - r.right });
          setOpen((o) => !o);
        }}
        aria-label={`More actions for "${title}"`}
        aria-haspopup="menu"
        aria-expanded={open}
        className={`grid h-7 w-7 place-items-center rounded-md text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700 ${open ? "bg-zinc-100 text-zinc-700" : ""}`}
      >
        <Ellipsis className="h-4 w-4" />
      </button>
      {open && (
        <div role="menu" style={{ top: at.top, right: at.right }} className="fixed z-50 w-44 rounded-xl border border-zinc-200 bg-white p-1 shadow-pop">
          {canDuplicate && (
            <button type="button" role="menuitem" className={item} disabled={pending} onClick={run}>
              <CopyPlus className="h-4 w-4 text-zinc-400" /> {pending ? "Duplicating…" : "Duplicate"}
            </button>
          )}
          <button type="button" role="menuitem" className={item} onClick={copyLink}>
            {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Link2 className="h-4 w-4 text-zinc-400" />}
            {copied ? "Copied" : "Copy link"}
          </button>
          {error && <p className="px-2.5 py-1 text-xs text-rose-600">{error}</p>}
        </div>
      )}
    </div>
  );
}
