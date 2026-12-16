"use client";

import { useState, useTransition } from "react";
import { createTask, deleteTask, updateTask } from "@/app/actions/tasks";
import { CONTENT_TYPES, PLATFORMS, PRIORITIES, STATUSES, mergeJobRoles } from "@/lib/constants";
import type { Client, Profile, Task } from "@/lib/types";

type Props = {
  task?: Task;
  clients: Pick<Client, "id" | "name">[];
  team: Pick<Profile, "id" | "full_name" | "email" | "job_role">[];
  defaultClientId?: string;
  canDelete?: boolean;
  /** Internal roles to offer (built-in + custom). */
  roles?: string[];
};

export function TaskForm({ task, clients, team, defaultClientId, canDelete, roles = [] }: Props) {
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
    <form action={onSubmit} onChange={() => setDirty(true)} className="space-y-4">
      {!task && (
        <div>
          <label className="label">Title</label>
          <input name="title" required autoFocus className="input" placeholder="e.g. Diwali carousel — 5 slides" />
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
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
            {mergeJobRoles([...roles, task?.job_role, ...team.map((p) => p.job_role)]).map((r) => (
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
        <label className="label">Caption (the client can see this once the post is sent to them)</label>
        <textarea name="caption" rows={4} defaultValue={task?.caption ?? ""} className="input" />
      </div>
      <input type="hidden" name="client_visible_present" value="1" />
      <label className="flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-sm">
        <input type="checkbox" name="client_visible" defaultChecked={task?.client_visible ?? false} className="mt-0.5" />
        <span>
          <span className="font-medium">Send to client</span>
          <span className="block text-xs text-zinc-600">
            Shows this post, its caption, assets and the client board in the client&apos;s portal.
          </span>
        </span>
      </label>
      <div className="flex items-center gap-2">
        <button disabled={pending || (!!task && !dirty)} className="btn">
          {pending ? "Saving…" : task ? "Save changes" : "Create task"}
        </button>
        {saved && <span className="text-sm text-emerald-600">Saved</span>}
        {error && <span className="text-sm text-red-600">{error}</span>}
        {task && canDelete && (
          <button
            type="button"
            className="btn-danger ml-auto"
            disabled={pending}
            onClick={() => {
              if (confirm("Delete this task and all its assets and comments?")) start(async () => void (await deleteTask(task.id)));
            }}
          >
            Delete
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
      className="w-full rounded-lg border border-transparent bg-transparent px-1 py-0.5 text-2xl font-semibold tracking-tight outline-none hover:border-zinc-200 focus:border-zinc-300"
    />
  );
}
