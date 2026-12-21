"use client";

import { CategoryChip, type CategoryColors } from "./ops-bits";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { ArrowLeft, Check, ExternalLink, Link2, Plus, Repeat, Trash2, X } from "lucide-react";
import { deleteOpsTask, updateOpsTask } from "@/app/actions/ops";
import { cleanLink, isOpsOverdue, OPS_REPEATS, OPS_STATUSES, type OpsLink, type OpsTask } from "@/lib/ops";
import { useWorkflow } from "@/components/workflow-provider";
import { fmtDate, timeAgo } from "@/lib/dates";
import type { Profile } from "@/lib/types";
import { Avatar, ClientDot, INTERNAL_COLOR } from "@/components/badges";
import { PeopleSelect } from "@/components/chip-select";
import { DuplicateTaskButton } from "@/components/duplicate-task";

type Person = Pick<Profile, "id" | "full_name" | "email" | "avatar_url" | "job_role">;

/** Local state that resets whenever the saved value changes (e.g. after a refresh). */
function useSynced<T>(value: T) {
  const [v, setV] = useState(value);
  const [prev, setPrev] = useState(value);
  if (prev !== value) {
    setPrev(value);
    setV(value);
  }
  return [v, setV] as const;
}

const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2));

export function OpsDetail({
  task: initial,
  people,
  categories,
  categoryColors,
  canDelete,
  children,
  top,
  reviewerPool,
}: {
  task: OpsTask;
  people: Person[];
  categories: string[];
  categoryColors?: CategoryColors;
  canDelete: boolean;
  /** Comments, rendered below the links. */
  children?: React.ReactNode;
  /** Shown above the title card (the Review panel). */
  top?: React.ReactNode;
  /** People whose role can review; only they are offered as reviewers. */
  reviewerPool?: string[];
}) {
  const wf = useWorkflow();
  const router = useRouter();
  const [task, setTask] = useSynced(initial);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();
  const saved = useRef<ReturnType<typeof setTimeout>>(undefined);
  const byId = new Map(people.map((p) => [p.id, p]));


  function save(patch: Partial<OpsTask>) {
    const before = task;
    setTask((t) => ({ ...t, ...patch }));
    setState("saving");
    setError(null);
    start(async () => {
      const res = await updateOpsTask(task.id, patch);
      if ("error" in res) {
        setTask(before);
        setState("error");
        setError(res.error);
        return;
      }
      setState("saved");
      clearTimeout(saved.current);
      saved.current = setTimeout(() => setState("idle"), 1500);
      if ("status" in patch || "repeat" in patch) router.refresh();
    });
  }

  const cats = task.category && !categories.includes(task.category) ? [...categories, task.category] : categories;
  const late = isOpsOverdue(task);
  const owner = task.owner_id ? byId.get(task.owner_id) : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2 text-sm text-zinc-500">
        <Link href="/internal" className="inline-flex items-center gap-1.5 rounded-md px-1 py-0.5 transition hover:bg-zinc-100 hover:text-zinc-900">
          <ArrowLeft className="h-4 w-4" />
          <ClientDot color={INTERNAL_COLOR} /> Internal &amp; ops
        </Link>
        {task.category && <span className="inline-flex items-center gap-1.5">/ <CategoryChip label={task.category} colors={categoryColors} className="text-xs" /></span>}
        <span className="ml-auto text-xs" aria-live="polite">
          {state === "saving" && "Saving…"}
          {state === "saved" && <span className="text-emerald-600">Saved</span>}
          {state === "error" && <span className="text-rose-600">{error}</span>}
        </span>
        <DuplicateTaskButton kind="ops" id={task.id} />
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-5">
          {top}
          <div className="card space-y-4 p-4 sm:p-5">
            <div className="flex items-start gap-3">
              <button
                type="button"
                onClick={() => save({ status: task.status === "done" ? "todo" : "done" })}
                aria-label={task.status === "done" ? "Mark not done" : "Mark done"}
                className={`mt-1 grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 transition ${
                  task.status === "done" ? "border-emerald-500 bg-emerald-500 text-white" : "border-zinc-300 text-transparent hover:border-emerald-500 hover:text-emerald-500"
                }`}
              >
                <Check className="h-3.5 w-3.5" strokeWidth={3} />
              </button>
              <TitleField value={task.title} onSave={(title) => save({ title })} done={task.status === "done"} />
            </div>
            {task.status === "done" && task.next_id && (
              <p className="flex items-center gap-2 rounded-lg bg-violet-50 px-3 py-2 text-sm text-violet-800">
                <Repeat className="h-4 w-4" /> Repeats: the next one is ready.
                <Link href={`/internal/${task.next_id}`} className="font-semibold underline underline-offset-2">
                  Open it
                </Link>
              </p>
            )}
            <NotesField value={task.notes ?? ""} onSave={(notes) => save({ notes: notes || null })} />
          </div>

          <Links links={task.links ?? []} onChange={(links) => save({ links })} />
          {children}
        </div>

        <aside className="space-y-4">
          <div className="card space-y-4 p-4">
            <Field label="Status">
              <select value={task.status} onChange={(e) => save({ status: e.target.value as OpsTask["status"] })} className="input">
                {OPS_STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Owner">
              <select value={task.owner_id ?? ""} onChange={(e) => save({ owner_id: e.target.value || null })} className="input">
                <option value="">Nobody yet</option>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.full_name || p.email}
                  </option>
                ))}
              </select>
              {owner && (
                <div className="mt-1.5 flex items-center gap-1.5 text-xs text-zinc-500">
                  <Avatar profile={owner} size={16} /> Responsible for getting it done
                </div>
              )}
            </Field>
            <Field label="Helpers">
              <PeopleSelect
                people={people.filter((p) => p.id !== task.owner_id)}
                value={task.helper_ids ?? []}
                onChange={(helper_ids) => save({ helper_ids })}
                placeholder="Add people"
              />
            </Field>
            <Field label="Reviewer">
              <PeopleSelect
                people={reviewerPool ? people.filter((p) => reviewerPool.includes(p.id) || (task.reviewer_ids ?? []).includes(p.id)) : people}
                value={task.reviewer_ids ?? []}
                onChange={(reviewer_ids) => save({ reviewer_ids })}
                placeholder="Who checks it"
              />
            </Field>
            <Field label="Due">
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={task.due_date ?? ""}
                  onChange={(e) => save({ due_date: e.target.value || null })}
                  className={`input ${late ? "!text-rose-600" : ""}`}
                />
                {task.due_date && (
                  <button type="button" onClick={() => save({ due_date: null })} className="icon-btn" aria-label="Clear due date">
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
              {late && <p className="mt-1 text-xs font-medium text-rose-600">Overdue</p>}
            </Field>
            <Field label="Repeat">
              <select value={task.repeat} onChange={(e) => save({ repeat: e.target.value as OpsTask["repeat"] })} className="input">
                {OPS_REPEATS.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
              {task.repeat !== "none" && <p className="mt-1 text-xs text-zinc-500">Ticking it done creates the next one{task.due_date ? "" : ", due one period from today"}.</p>}
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Priority">
                <select value={task.priority} onChange={(e) => save({ priority: e.target.value as OpsTask["priority"] })} className="input">
                  {wf.prioritiesFor(task.priority).map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Category">
                <select value={task.category ?? ""} onChange={(e) => save({ category: e.target.value || null })} className="input">
                  <option value="">None</option>
                  {cats.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </Field>
            </div>
          </div>
          <div className="space-y-1 px-1 text-xs text-zinc-500">
            <p>
              Created {timeAgo(task.created_at)}
              {task.created_by && byId.get(task.created_by) ? ` by ${byId.get(task.created_by)!.full_name || byId.get(task.created_by)!.email}` : ""}
            </p>
            {task.completed_at && <p>Done {fmtDate(task.completed_at.slice(0, 10), "d MMM yyyy")}</p>}
          </div>
          {canDelete && <DeleteButton id={task.id} />}
        </aside>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="label">{label}</label>
      {children}
    </div>
  );
}

function TitleField({ value, onSave, done }: { value: string; onSave: (v: string) => void; done: boolean }) {
  const [v, setV] = useSynced(value);
  const commit = () => {
    const t = v.trim().replace(/\s+/g, " ");
    if (!t) setV(value);
    else if (t !== value) onSave(t);
  };
  return (
    <textarea
      value={v}
      rows={1}
      maxLength={300}
      onChange={(e) => setV(e.target.value.replace(/\n/g, " "))}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          (e.target as HTMLTextAreaElement).blur();
        }
        if (e.key === "Escape") setV(value);
      }}
      aria-label="Title"
      className={`field-sizing-content w-full resize-none bg-transparent text-xl font-semibold leading-snug tracking-tight outline-none ${done ? "text-zinc-400 line-through" : "text-zinc-900"}`}
    />
  );
}

function NotesField({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [v, setV] = useSynced(value);
  return (
    <textarea
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => v.trim() !== value.trim() && onSave(v.trim())}
      placeholder="Add notes, context or steps…"
      className="field-sizing-content min-h-20 w-full resize-none rounded-lg bg-zinc-50/80 px-3 py-2.5 text-sm leading-relaxed text-zinc-800 outline-none ring-1 ring-transparent transition placeholder:text-zinc-400 focus:bg-white focus:ring-violet-200"
      aria-label="Notes"
    />
  );
}

function Links({ links, onChange }: { links: OpsLink[]; onChange: (next: OpsLink[]) => void }) {
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const [open, setOpen] = useState(false);
  const add = () => {
    const u = cleanLink(url);
    if (!u) return;
    onChange([...links, { id: newId(), url: u, name: name.trim() || u.replace(/^https?:\/\/(www\.)?/, "").slice(0, 80) }]);
    setUrl("");
    setName("");
    setOpen(false);
  };
  return (
    <div className="card p-4 sm:p-5">
      <div className="mb-3 flex items-center gap-2">
        <Link2 className="h-4 w-4 text-zinc-400" />
        <h2 className="section-title">Links &amp; files</h2>
        {!open && (
          <button type="button" onClick={() => setOpen(true)} className="btn-ghost btn-sm ml-auto">
            <Plus className="h-3.5 w-3.5" /> Add link
          </button>
        )}
      </div>
      {links.length === 0 && !open && <p className="text-sm text-zinc-400">Paste Drive, Docs or Sheets links, invoices, job posts…</p>}
      {links.length > 0 && (
        <ul className="space-y-1">
          {links.map((l) => (
            <li key={l.id} className="group flex items-center gap-2 rounded-lg px-1 py-1.5 hover:bg-zinc-50">
              <ExternalLink className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
              <a href={l.url} target="_blank" rel="noreferrer noopener" className="min-w-0 flex-1 truncate text-sm font-medium text-violet-700 hover:underline">
                {l.name}
              </a>
              <button type="button" onClick={() => onChange(links.filter((x) => x.id !== l.id))} className="icon-btn !h-6 !w-6 opacity-0 group-hover:opacity-100 focus:opacity-100" aria-label={`Remove ${l.name}`}>
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {open && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
          className="mt-2 grid gap-2 sm:grid-cols-[1fr_1fr_auto]"
        >
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" className="input" autoFocus aria-label="Link" />
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name (optional)" className="input" aria-label="Link name" />
          <div className="flex gap-2">
            <button className="btn btn-sm" disabled={!url.trim()}>
              Add
            </button>
            <button type="button" onClick={() => setOpen(false)} className="btn-ghost btn-sm">
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

function DeleteButton({ id }: { id: string }) {
  const [armed, setArmed] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <div className="px-1">
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          if (!armed) return setArmed(true);
          start(async () => {
            const res = await deleteOpsTask(id);
            if (res && "error" in res) setError(res.error ?? null);
          });
        }}
        className={`inline-flex items-center gap-1.5 text-sm font-medium transition ${armed ? "text-rose-700" : "text-zinc-400 hover:text-rose-600"}`}
      >
        <Trash2 className="h-4 w-4" /> {armed ? "Click again to delete for good" : "Delete task"}
      </button>
      {error && <p className="mt-1 text-xs text-rose-600">{error}</p>}
    </div>
  );
}
