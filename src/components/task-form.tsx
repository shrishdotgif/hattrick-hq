"use client";

import { useState, useTransition } from "react";
import { createTask, deleteTask, updateTask } from "@/app/actions/tasks";
import { CONTENT_TYPES, PLATFORMS, PRIORITIES, STATUSES, mergeJobRoles } from "@/lib/constants";
import type { Client, Profile, Task } from "@/lib/types";
import type { Role } from "@/lib/permissions";

const SIGN_OFF = new Set(["approved", "scheduled", "published"]);

/** Role names for the task Role field: the real roles, plus whatever the task already has. */
function roleOptions(roles: string[], current: string | null | undefined, team: { job_role: string | null }[]) {
  if (!roles.length) return mergeJobRoles([current, ...team.map((p) => p.job_role)]);
  const out = [...roles];
  if (current && !out.some((r) => r.toLowerCase() === current.toLowerCase())) out.push(current);
  return out;
}

type Props = {
  task?: Task;
  clients: Pick<Client, "id" | "name">[];
  team: Pick<Profile, "id" | "full_name" | "email" | "job_role">[];
  defaultClientId?: string;
  canDelete?: boolean;
  /** Role names to offer in the Role field. */
  roles?: string[];
  /** The signed-in person's role; fields it doesn't allow are locked. */
  perms?: Role | null;
};

export function TaskForm({ task, clients, team, defaultClientId, canDelete, roles = [], perms }: Props) {
  // Editing an existing task needs "Edit task details"; a new task only needs "Create tasks".
  const lock = !!task && perms ? !perms.edit_tasks : false;
  const canSignOff = perms ? perms.approve_status : true;
  const canSend = perms ? perms.send_to_client : true;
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
          <select name="client_id" disabled={lock} required defaultValue={task?.client_id ?? defaultClientId ?? ""} className="input">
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
            name="assignee_id" disabled={lock}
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
          <select name="job_role" disabled={lock} value={role} onChange={(e) => setRole(e.target.value)} className="input">
            <option value="">—</option>
            {roleOptions(roles, task?.job_role, team).map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">Priority</label>
          <select name="priority" disabled={lock} defaultValue={task?.priority ?? "medium"} className="input">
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
              <option key={s.value} value={s.value} disabled={!canSignOff && SIGN_OFF.has(s.value) && s.value !== task?.status}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">Deadline</label>
          <input type="date" name="deadline" disabled={lock} defaultValue={task?.deadline ?? ""} className="input" />
        </div>
        <div>
          <label className="label">Delivery date</label>
          <input type="date" name="delivery_date" disabled={lock} defaultValue={task?.delivery_date ?? ""} className="input" />
        </div>
        <div>
          <label className="label">Publish date</label>
          <input type="date" name="publish_date" disabled={lock} defaultValue={task?.publish_date ?? ""} className="input" />
        </div>
        <div>
          <label className="label">Platform</label>
          <select name="platform" disabled={lock} defaultValue={task?.platform ?? ""} className="input">
            <option value="">—</option>
            {PLATFORMS.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </div>
        <div className="col-span-2">
          <label className="label">Content type</label>
          <select name="content_type" disabled={lock} defaultValue={task?.content_type ?? ""} className="input">
            <option value="">—</option>
            {CONTENT_TYPES.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </div>
      </div>
      <div>
        <label className="label">Brief / description</label>
        <textarea name="description" disabled={lock} rows={task ? 4 : 3} defaultValue={task?.description ?? ""} className="input" />
      </div>
      <div>
        <label className="label">Caption (the client can see this once the post is sent to them)</label>
        <textarea name="caption" disabled={lock} rows={4} defaultValue={task?.caption ?? ""} className="input" />
      </div>
      {lock && <p className="rounded-lg bg-zinc-50 p-3 text-xs text-zinc-600">Your role can change this task&apos;s status but not its details.</p>}
      {canSend && <input type="hidden" name="client_visible_present" value="1" />}
      <label className={`flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-sm ${canSend ? "" : "opacity-60"}`}>
        <input type="checkbox" name="client_visible" disabled={!canSend} defaultChecked={task?.client_visible ?? false} className="mt-0.5" />
        <span>
          <span className="font-medium">Send to client</span>
          <span className="block text-xs text-zinc-600">
            {canSend
              ? "Shows this post, its caption, assets and the client board in the client\u2019s portal."
              : "Your role can\u2019t send posts to the client. Ask someone who can."}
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
              if (!confirm("Delete this task and all its assets and comments?")) return;
              start(async () => {
                const r = await deleteTask(task.id);
                if (r && "error" in r && r.error) setError(r.error);
              });
            }}
          >
            Delete
          </button>
        )}
      </div>
    </form>
  );
}

export function TitleEditor({ task, editable = true }: { task: Task; editable?: boolean }) {
  const [title, setTitle] = useState(task.title);
  const [pending, start] = useTransition();
  if (!editable) return <h1 className="px-1 py-0.5 text-2xl font-semibold tracking-tight">{task.title}</h1>;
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
