"use client";

import { useState, useTransition } from "react";
import { createTask, deleteTask, updateTask } from "@/app/actions/tasks";
import { PRIORITIES, statusesFor } from "@/lib/constants";
import type { Client, ClientFieldSetup, CustomValue, Profile, Task, TaskField, TaskOption } from "@/lib/types";
import { resolveSetup } from "@/lib/field-setup";
import { canSeeInternal, type Role } from "@/lib/permissions";
import { ChipSelect, PeopleSelect, type ChipOption } from "./chip-select";

const SIGN_OFF = new Set(["approved", "scheduled", "published"]);

type Person = Pick<Profile, "id" | "full_name" | "email" | "avatar_url" | "job_role">;

type Props = {
  task?: Task;
  clients: Pick<Client, "id" | "name">[];
  team: Person[];
  /** A client's id, or "internal" for an Internal & ops task. */
  defaultClientId?: string;
  canDelete?: boolean;
  /** Pick-lists admins manage (platforms, formats, sizes, tags). */
  options?: TaskOption[];
  /** Custom fields admins added. */
  fields?: TaskField[];
  /** Each customised client's setup; the form shows what the chosen client uses. */
  setups?: ClientFieldSetup[];
  /** The signed-in person's role; fields it doesn't allow are locked. */
  perms?: Role | null;
};

const asChips = (options: TaskOption[]): ChipOption[] => options.map((o) => ({ value: o.label, label: o.label, color: o.color }));

export function TaskForm({ task, clients, team, defaultClientId, canDelete, options = [], fields = [], setups = [], perms }: Props) {
  // Editing an existing task needs "Edit task details"; a new task only needs "Create tasks".
  const lock = !!task && perms ? !perms.edit_tasks : false;
  const canSignOff = perms ? perms.approve_status : true;
  const canSend = perms ? perms.send_to_client : true;
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [dirty, setDirty] = useState(false);
  const canInternal = perms ? canSeeInternal(perms) : false;
  const [internal, setInternal] = useState(task ? task.internal : defaultClientId === "internal" && canInternal);
  const [clientId, setClientId] = useState(task?.client_id ?? (defaultClientId !== "internal" ? defaultClientId : "") ?? "");
  const categories = options.filter((o) => o.kind === "category").map((o) => o.label);
  if (task?.category && !categories.includes(task.category)) categories.push(task.category);
  const statuses = statusesFor(internal);
  const [assignees, setAssignees] = useState<string[]>(task?.assignee_ids ?? []);
  const [reviewers, setReviewers] = useState<string[]>(task?.reviewer_ids ?? []);
  const [platforms, setPlatforms] = useState<string[]>(task?.platforms ?? []);
  const [sizes, setSizes] = useState<string[]>(task?.sizes ?? []);
  const [tags, setTags] = useState<string[]>(task?.tags ?? []);
  const [custom, setCustom] = useState<Record<string, CustomValue>>(task?.custom ?? {});

  const touch = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setDirty(true);
  };

  // Fields and choices follow the client picked (internal tasks use the workspace setup). Values for fields that client doesn't use are kept, just not shown.
  const setup = resolveSetup(internal ? null : clientId, options, fields, setups);
  const show = setup.shows;
  const optionsOf = (kind: TaskOption["kind"]) => asChips(setup.options(kind));
  const formats = optionsOf("format");
  const currentFormat = task?.content_type;
  if (currentFormat && !formats.some((f) => f.value === currentFormat)) formats.push({ value: currentFormat, label: currentFormat });
  const liveFields = setup.fields.filter((f) => !f.archived || (task?.custom?.[f.id] ?? null) !== null);
  const clientCampaigns = setup.options("campaign").map((o) => o.label);

  async function onSubmit(form: FormData) {
    setError(null);
    form.set("custom", JSON.stringify(custom));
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
        {(canInternal || internal) && (
          <div className="col-span-2">
            <label className="label">This task is for</label>
            <div className="flex overflow-hidden rounded-lg border border-zinc-200 text-sm">
              {[
                { value: false, label: "A client" },
                { value: true, label: "Internal & ops" },
              ].map((o) => (
                <button
                  key={o.label}
                  type="button"
                  disabled={lock || !canInternal}
                  onClick={() => {
                    if (internal === o.value) return;
                    setInternal(o.value);
                    setDirty(true);
                  }}
                  className={`flex-1 px-3 py-1.5 font-medium ${
                    internal === o.value ? (o.value ? "bg-violet-600 text-white" : "bg-zinc-900 text-white") : "bg-white text-zinc-600 hover:bg-zinc-50"
                  }`}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </div>
        )}
        {internal ? (
          <div className="col-span-2">
            {!lock && <input type="hidden" name="client_id" value="internal" />}
            <label className="label">Category</label>
            <select name="category" disabled={lock} defaultValue={task?.category ?? ""} className="input">
              <option value="">—</option>
              {categories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </div>
        ) : (
          <div className="col-span-2">
            <label className="label">Client</label>
            <select name="client_id" disabled={lock} required value={clientId} onChange={(e) => setClientId(e.target.value)} className="input">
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
        )}
        {!internal && show("campaign") && (
        <div className="col-span-2">
          <label className="label">Campaign / series</label>
          <input
            name="campaign"
            disabled={lock}
            defaultValue={task?.campaign ?? ""}
            list="campaign-suggestions"
            maxLength={80}
            placeholder="e.g. Off the Desk"
            className="input"
          />
          <datalist id="campaign-suggestions">
            {clientCampaigns.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </div>
        )}
        <div className="col-span-2">
          <label className="label">Assigned to</label>
          <PeopleSelect name="assignee_ids" people={team} value={assignees} onChange={touch(setAssignees)} disabled={lock} placeholder="Unassigned" />
        </div>
        <div>
          <label className="label">Status</label>
          <select
            key={internal ? "internal" : "client"}
            name="status"
            defaultValue={statuses.some((s) => s.value === task?.status) ? task?.status : "todo"}
            className="input"
          >
            {statuses.map((s) => (
              <option key={s.value} value={s.value} disabled={!canSignOff && SIGN_OFF.has(s.value) && s.value !== task?.status}>
                {s.label}
              </option>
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
          <label className="label">Deadline</label>
          <input type="date" name="deadline" disabled={lock} defaultValue={task?.deadline ?? ""} className="input" />
        </div>
        {!internal && (
          <>
        <div>
          <label className="label">Publish date</label>
          <input type="date" name="publish_date" disabled={lock} defaultValue={task?.publish_date ?? ""} className="input" />
        </div>
        {show("delivery_date") && (
        <div>
          <label className="label">Delivery date</label>
          <input type="date" name="delivery_date" disabled={lock} defaultValue={task?.delivery_date ?? ""} className="input" />
        </div>
        )}
        {show("shoot_date") && (
        <div>
          <label className="label">Shoot date</label>
          <input type="date" name="shoot_date" disabled={lock} defaultValue={task?.shoot_date ?? ""} className="input" />
        </div>
        )}
        {show("platforms") && (
        <div className="col-span-2">
          <label className="label">Platforms</label>
          <ChipSelect name="platforms" options={optionsOf("platform")} value={platforms} onChange={touch(setPlatforms)} disabled={lock} placeholder="Pick platforms" />
        </div>
        )}
        {show("format") && (
        <div>
          <label className="label">Format</label>
          <select name="content_type" disabled={lock} defaultValue={task?.content_type ?? ""} className="input">
            <option value="">—</option>
            {formats.map((f) => (
              <option key={f.value}>{f.value}</option>
            ))}
          </select>
        </div>
        )}
        {show("sizes") && (
        <div>
          <label className="label">Sizes</label>
          <ChipSelect name="sizes" options={optionsOf("size")} value={sizes} onChange={touch(setSizes)} disabled={lock} placeholder="9:16, 4:5…" colored={false} />
        </div>
        )}
          </>
        )}
        {show("tags") && (
        <div className="col-span-2">
          <label className="label">Tags</label>
          <ChipSelect name="tags" options={optionsOf("tag")} value={tags} onChange={touch(setTags)} disabled={lock} placeholder="Add tags" />
        </div>
        )}
        {show("reviewers") && (
        <div className="col-span-2">
          <label className="label">Reviewers</label>
          <PeopleSelect name="reviewer_ids" people={team} value={reviewers} onChange={touch(setReviewers)} disabled={lock} placeholder="Who signs off internally" />
        </div>
        )}
        {!internal && show("live_url") && (
        <div className="col-span-2">
          <label className="label">Live post link</label>
          <input name="live_url" disabled={lock} defaultValue={task?.live_url ?? ""} placeholder="Paste the published URL" className="input" />
          {task?.live_url && (
            <a href={task.live_url} target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs text-zinc-600 underline hover:text-zinc-900">
              Open live post ↗
            </a>
          )}
        </div>
        )}
        {liveFields.map((f) => (
          <div key={f.id} className={f.type === "checkbox" || f.type === "number" || f.type === "date" ? "" : "col-span-2"}>
            {f.type !== "checkbox" && <label className="label">{f.name}</label>}
            <CustomFieldInput
              field={f}
              value={custom[f.id] ?? null}
              team={team}
              disabled={lock}
              onChange={(v) => {
                setCustom((c) => ({ ...c, [f.id]: v }));
                setDirty(true);
              }}
            />
          </div>
        ))}
      </div>
      <div>
        <label className="label">{internal ? "Details" : "Brief"}</label>
        <textarea name="description" disabled={lock} rows={task ? 4 : 3} defaultValue={task?.description ?? ""} className="input" />
      </div>
      {!internal && (
      <div>
        <label className="label">Copy + caption (the client can see this once the post is sent to them)</label>
        <textarea name="caption" disabled={lock} rows={5} defaultValue={task?.caption ?? ""} className="input" />
      </div>
      )}
      {lock && <p className="rounded-lg bg-zinc-50 p-3 text-xs text-zinc-600">Your role can change this task&apos;s status but not its details.</p>}
      {canSend && !internal && <input type="hidden" name="client_visible_present" value="1" />}
      {!internal && (
      <label className={`flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-sm ${canSend ? "" : "opacity-60"}`}>
        <input type="checkbox" name="client_visible" disabled={!canSend} defaultChecked={task?.client_visible ?? false} className="mt-0.5" />
        <span>
          <span className="font-medium">Send to client</span>
          <span className="block text-xs text-zinc-600">
            {canSend
              ? "Shows this post, its caption, deliverables and the client board in the client\u2019s portal. Client files, attachments and links stay internal."
              : "Your role can\u2019t send posts to the client. Ask someone who can."}
          </span>
        </span>
      </label>
      )}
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
              if (!confirm("Delete this task and all its files and comments?")) return;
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

/** The input for one custom field, by its type. */
function CustomFieldInput({
  field,
  value,
  onChange,
  team,
  disabled,
}: {
  field: TaskField;
  value: CustomValue;
  onChange: (v: CustomValue) => void;
  team: Person[];
  disabled?: boolean;
}) {
  const str = typeof value === "string" ? value : typeof value === "number" ? String(value) : "";
  const list = Array.isArray(value) ? value : typeof value === "string" && value ? [value] : [];
  const opts = field.options.map((o) => ({ value: o, label: o }));
  switch (field.type) {
    case "long_text":
      return <textarea className="input" rows={3} disabled={disabled} value={str} onChange={(e) => onChange(e.target.value || null)} />;
    case "number":
      return (
        <input
          type="number"
          step="any"
          className="input"
          disabled={disabled}
          value={str}
          onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
        />
      );
    case "date":
      return <input type="date" className="input" disabled={disabled} value={str} onChange={(e) => onChange(e.target.value || null)} />;
    case "link":
      return (
        <div>
          <input className="input" disabled={disabled} value={str} placeholder="https://…" onChange={(e) => onChange(e.target.value || null)} />
          {/^https?:\/\//.test(str) && (
            <a href={str} target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs text-zinc-600 underline">
              Open ↗
            </a>
          )}
        </div>
      );
    case "checkbox":
      return (
        <label className="flex h-full items-center gap-2 pt-5 text-sm">
          <input type="checkbox" disabled={disabled} checked={value === true} onChange={(e) => onChange(e.target.checked)} />
          {field.name}
        </label>
      );
    case "select":
      return <ChipSelect options={opts} value={list} onChange={(v) => onChange(v[0] ?? null)} multiple={false} disabled={disabled} />;
    case "multi_select":
      return <ChipSelect options={opts} value={list} onChange={(v) => onChange(v.length ? v : null)} disabled={disabled} />;
    case "person":
      return <PeopleSelect people={team} value={list} onChange={(v) => onChange(v[0] ?? null)} multiple={false} disabled={disabled} placeholder="Pick someone" />;
    case "people":
      return <PeopleSelect people={team} value={list} onChange={(v) => onChange(v.length ? v : null)} disabled={disabled} />;
    default:
      return <input className="input" disabled={disabled} value={str} onChange={(e) => onChange(e.target.value || null)} />;
  }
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
