"use client";

import { useState, useTransition } from "react";
import { createTask, deleteTask, updateTask } from "@/app/actions/tasks";
import { Check, Send, Trash2 } from "lucide-react";
import { CONTENT_TYPES, JOB_ROLES, PLATFORMS, PRIORITIES, STATUSES } from "@/lib/constants";
import type { Client, Profile, Task } from "@/lib/types";

type Props = {
  task?: Task;
  clients: Pick<Client, "id" | "name">[];
  team: Pick<Profile, "id" | "full_name" | "email" | "job_role">[];
  defaultClientId?: string;
  canDelete?: boolean;
};

export function TaskForm({ task, clients, team, defaultClientId, canDelete }: Props) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [role, setRole] = useState(task?.job_role ?? "");
  const [dirty, setDirty] = useState(false);

  async function onSubmit(form: FormData) {
    setError(null);
    start(async () => {
      const res = task ? await updateTask(task.id, form) : await createTask(form);
      if (res && "error" in res && res.error) setError(res.error);
      else if (task) {
        setSaved(true);
        setDirty(false);
        setTimeout(() => setSaved(false), 2000);
      }
    });
  }

  return (
    <form action={onSubmit} onChange={() => setDirty(true)} className="space-y-5">
      {!task && (
        <div>
          <label className="label">Title</label>
          <input name="title" required autoFocus className="input !py-2.5 !text-base font-medium" placeholder="e.g. Diwali carousel, 5 slides" />
        </div>
      )}
      <div className="grid grid-cols-2 gap-x-3 gap-y-4">
        <div className="col-span-2">
          <label className="label">Client</label>
          <select name="client_id" required defaultValue={task?.client_id ?? defaultClientId ?? ""} className="input">
            <option value="" disabled>
              Choose a client
            </option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">Assignee</label>
          <select
            name="assignee_id"
            defaultValue={task?.assignee_id ?? ""}
            className="input"
            onChange={(e) => {
              const p = team.find((t) => t.id === e.target.value);
              if (p?.job_role && !role) setRole(p.job_role);
            }}
          >
            <option value="">Unassigned</option>
            {team.map((p) => (
              <option key={p.id} value={p.id}>
                {p.full_name || p.email}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">Role</label>
          <select name="job_role" value={role} onChange={(e) => setRole(e.target.value)} className="input">
            <option value="">—</option>
            {JOB_ROLES.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">Priority</label>
          <select name="priority" defaultValue={task?.priority ?? "medium"} className="input">
            {PRIORITIES.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">Status</label>
          <select name="status" defaultValue={task?.status ?? "todo"} className="input">
            {STATUSES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">Deadline</label>
          <input type="date" name="deadline" defaultValue={task?.deadline ?? ""} className="input" />
        </div>
        <div>
          <label className="label">Delivery date</label>
          <input type="date" name="delivery_date" defaultValue={task?.delivery_date ?? ""} className="input" />
        </div>
        <div>
          <label className="label">Publish date</label>
          <input type="date" name="publish_date" defaultValue={task?.publish_date ?? ""} className="input" />
        </div>
        <div>
          <label className="label">Platform</label>
          <select name="platform" defaultValue={task?.platform ?? ""} className="input">
            <option value="">—</option>
            {PLATFORMS.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </div>
        <div className="col-span-2">
          <label className="label">Content type</label>
          <select name="content_type" defaultValue={task?.content_type ?? ""} className="input">
            <option value="">—</option>
            {CONTENT_TYPES.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </div>
      </div>
      <div>
        <label className="label">Brief / description</label>
        <textarea name="description" rows={task ? 4 : 3} defaultValue={task?.description ?? ""} className="input" />
      </div>
      <div>
        <label className="label">Caption</label>
        <textarea name="caption" rows={4} defaultValue={task?.caption ?? ""} className="input" />
        <p className="mt-1.5 text-xs text-zinc-500">The client sees this once the post is sent to them.</p>
      </div>
      <input type="hidden" name="client_visible_present" value="1" />
      <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-amber-200/80 bg-amber-50/60 p-3.5 text-sm transition has-[:checked]:border-amber-300 has-[:checked]:bg-amber-50">
        <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-amber-100 text-amber-700">
          <Send className="h-4 w-4" />
        </span>
        <span className="flex-1">
          <span className="font-semibold text-zinc-900">Send to client</span>
          <span className="mt-0.5 block text-xs leading-relaxed text-zinc-600">
            Shows this post, its caption, assets and the client board in the client&apos;s portal.
          </span>
        </span>
        <input type="checkbox" name="client_visible" defaultChecked={task?.client_visible ?? false} className="peer sr-only" />
        <span className="relative mt-1.5 h-5 w-9 shrink-0 rounded-full bg-zinc-300 transition after:absolute after:left-0.5 after:top-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:shadow after:transition peer-checked:bg-amber-500 peer-checked:after:translate-x-4 peer-focus-visible:ring-2 peer-focus-visible:ring-brand-500 peer-focus-visible:ring-offset-2" />
      </label>
      <div className="-mx-5 -mb-5 flex flex-wrap items-center gap-2 rounded-b-xl border-t border-zinc-100 bg-zinc-50/60 px-5 py-3.5">
        <button disabled={pending || (!!task && !dirty)} className="btn">
          {pending ? "Saving…" : task ? "Save changes" : "Create task"}
        </button>
        {saved && (
          <span className="inline-flex items-center gap-1 text-sm font-medium text-emerald-600">
            <Check className="h-4 w-4" /> Saved
          </span>
        )}
        {task && dirty && !pending && !saved && <span className="text-xs text-zinc-500">Unsaved changes</span>}
        {error && <span className="text-sm text-rose-600">{error}</span>}
        {task && canDelete && (
          <button
            type="button"
            className="btn-danger ml-auto"
            disabled={pending}
            onClick={() => {
              if (confirm("Delete this task and all its assets and comments?")) start(async () => void (await deleteTask(task.id)));
            }}
          >
            <Trash2 className="h-4 w-4" /> Delete
          </button>
        )}
      </div>
    </form>
  );
}

export function TitleEditor({ task }: { task: Task }) {
  const [title, setTitle] = useState(task.title);
  const [pending, start] = useTransition();
  return (
    <input
      value={title}
      disabled={pending}
      onChange={(e) => setTitle(e.target.value)}
      onBlur={() => {
        if (title.trim() && title !== task.title) {
          const f = new FormData();
          f.set("title", title.trim());
          start(async () => void (await updateTask(task.id, f)));
        }
      }}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      className="-mx-1 w-full rounded-lg border border-transparent bg-transparent px-1 py-0.5 text-2xl font-semibold tracking-tight text-zinc-950 outline-none transition hover:bg-white hover:border-zinc-200 focus:border-brand-400 focus:bg-white focus:ring-4 focus:ring-brand-500/10 sm:text-[28px]"
    />
  );
}
