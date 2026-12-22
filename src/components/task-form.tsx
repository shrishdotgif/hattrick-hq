"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { Send, Trash2 } from "lucide-react";
import { createTask, deleteTask, setTaskField, updateTask } from "@/app/actions/tasks";
import { useWorkflow } from "./workflow-provider";
import type { Client, ClientFieldSetup, CustomValue, Profile, Task, TaskField, TaskOption } from "@/lib/types";
import { resolveSetup, stagesFor } from "@/lib/field-setup";
import { hasPriority } from "@/lib/constants";
import { type Role } from "@/lib/permissions";
import { ChipSelect, PeopleSelect, type ChipOption } from "./chip-select";
import { SaveIndicator } from "./save-indicator";
import { useAutoSave, type SaveResult } from "@/lib/use-auto-save";

const SIGN_OFF = new Set(["internally_approved", "approved", "scheduled", "published"]);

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
  /** People whose role can review; only they are offered as reviewers. */
  reviewerPool?: string[];
  /** On an existing task, the card header's title; the form adds its Saving / Saved note beside it. */
  heading?: ReactNode;
};

const asChips = (options: TaskOption[]): ChipOption[] => options.map((o) => ({ value: o.label, label: o.label, color: o.color }));

/**
 * A form's values by field, for spotting what changed. Pick-lists send one value per pick plus a
 * `name__present` marker; they're read as one list so an emptied list still counts.
 */
function readForm(form: HTMLFormElement) {
  const fd = new FormData(form);
  const out = new Map<string, string>();
  for (const key of new Set(fd.keys())) {
    const name = key.endsWith("__present") ? key.slice(0, -"__present".length) : key;
    out.set(name, JSON.stringify(fd.getAll(name).map(String)));
  }
  return { fd, values: out };
}

export function TaskForm({ task, clients, team, defaultClientId, canDelete, options = [], fields = [], setups = [], perms, heading, reviewerPool }: Props) {
  // Editing an existing task needs "Edit task details"; a new task only needs "Create tasks".
  const lock = !!task && perms ? !perms.edit_tasks : false;
  const canSignOff = perms ? perms.approve_status : true;
  const canSend = perms ? perms.send_to_client : true;
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // Internal & ops work now lives in its own tracker; only tasks created before the move can still be internal.
  const internal = !!task?.internal;
  const [clientId, setClientId] = useState(task?.client_id ?? (defaultClientId !== "internal" ? defaultClientId : "") ?? "");
  const categories = options.filter((o) => o.kind === "category").map((o) => o.label);
  if (task?.category && !categories.includes(task.category)) categories.push(task.category);
  const wf = useWorkflow();
  const statuses = wf.statusesFor(internal, task?.status);
  const [assignees, setAssignees] = useState<string[]>(task?.assignee_ids ?? []);
  const [reviewers, setReviewers] = useState<string[]>(task?.reviewer_ids ?? []);
  const [platforms, setPlatforms] = useState<string[]>(task?.platforms ?? []);
  const [sizes, setSizes] = useState<string[]>(task?.sizes ?? []);
  const [tags, setTags] = useState<string[]>(task?.tags ?? []);
  const [custom, setCustom] = useState<Record<string, CustomValue>>(task?.custom ?? {});
  // On an existing task, status, stage and priority save the moment they change (like the tracker),
  // and follow the saved task when it changes elsewhere (the header chips or a list).
  const [status, setStatus] = useState(task?.status ?? "todo");
  const [priority, setPriority] = useState(task?.priority ?? "medium");
  const [stage, setStage] = useState(task?.stage ?? "");
  const [seen, setSeen] = useState({ status: task?.status, priority: task?.priority, stage: task?.stage });
  if (task && (task.status !== seen.status || task.priority !== seen.priority || task.stage !== seen.stage)) {
    setSeen({ status: task.status, priority: task.priority, stage: task.stage });
    setStatus(task.status);
    setPriority(task.priority);
    setStage(task.stage ?? "");
  }
  const [quickPending, startQuick] = useTransition();
  const [quickNote, setQuickNote] = useState<string | null>(null);
  function quickSave(field: "status" | "priority" | "stage", value: string, undo: string) {
    if (!task) return;
    setError(null);
    const set = { status: setStatus, priority: setPriority, stage: setStage }[field];
    set(value);
    startQuick(async () => {
      const r = await setTaskField(task.id, field, value);
      if (r && "error" in r && r.error) {
        set(undo);
        setError(r.error);
      } else {
        const label = field === "status" ? wf.statusMeta(value).label : field === "priority" ? wf.priorityMeta(value).label : value;
        const name = { status: "Status", priority: "Priority", stage: wf.label("stage", "Stage") }[field];
        setQuickNote(label ? `${name} set to ${label}` : `${name} cleared`);
        setTimeout(() => setQuickNote(null), 2000);
      }
    });
  }

  // An existing task saves itself a moment after each edit. Only the fields that changed since
  // the last save are sent, so a save never writes back an old value over something changed
  // elsewhere (the caption card, the header chips, someone else's edit).
  const formEl = useRef<HTMLFormElement | null>(null);
  const baseline = useRef<Map<string, string> | null>(null);
  const auto = useAutoSave(async (): Promise<SaveResult> => {
    const form = formEl.current;
    if (!task || !form) return { skipped: true };
    const { fd, values } = readForm(form);
    const last = (baseline.current ??= values);
    const send = new FormData();
    const sent = new Map<string, string>();
    for (const [name, v] of values) {
      // A field that just appeared (another client's setup) starts from what's saved, not as an edit.
      if (!last.has(name)) {
        last.set(name, v);
        continue;
      }
      if (last.get(name) === v) continue;
      sent.set(name, v);
      for (const x of fd.getAll(name)) send.append(name, x);
      if (fd.has(`${name}__present`)) send.set(`${name}__present`, "1");
    }
    if (!sent.size) return { skipped: true };
    const r = await updateTask(task.id, send);
    if (r && "error" in r && r.error) return { error: r.error };
    for (const [name, v] of sent) last.set(name, v);
  });
  // What's saved is the form as it first appears, before any edit.
  useEffect(() => {
    if (formEl.current) baseline.current = readForm(formEl.current).values;
  }, []);
  const edited = () => {
    if (task) auto.schedule();
  };
  const touch = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    edited();
  };

  // Fields and choices follow the client picked (internal tasks use the workspace setup). Values for fields that client doesn't use are kept, just not shown.
  const setup = resolveSetup(internal ? null : clientId, options, fields, setups, wf.raw.hiddenBuiltins);
  const show = setup.shows;
  const optionsOf = (kind: TaskOption["kind"]) => asChips(setup.options(kind));
  const stages = internal ? null : stagesFor(setup, task?.stage);
  const formats = optionsOf("format");
  const currentFormat = task?.content_type;
  if (currentFormat && !formats.some((f) => f.value === currentFormat)) formats.push({ value: currentFormat, label: currentFormat });
  const liveFields = setup.fields.filter((f) => !f.archived || (task?.custom?.[f.id] ?? null) !== null);
  const clientCampaigns = setup.options("campaign").map((o) => o.label);

  // A plain submit handler, not a form action: React resets a form after its action runs,
  // which snapped pick-lists (status, priority, format…) back to their old values and let
  // the next save quietly undo the change.
  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // Enter in a field of an existing task just saves now.
    if (task) return void auto.flush();
    const form = new FormData(e.currentTarget);
    setError(null);
    start(async () => {
      const res = await createTask(form);
      if (res && "error" in res && res.error) setError(res.error);
    });
  }

  const form = (
    <form
      ref={(el) => {
        // Kept after the form leaves the page, so a last pending save can still read it.
        if (el) formEl.current = el;
      }}
      onSubmit={onSubmit}
      onChange={edited}
      onBlur={() => task && auto.busy() && void auto.flush()}
      className="space-y-5"
    >
      {!task && (
        <div>
          <label className="label">Title</label>
          <input name="title" required autoFocus className="input" placeholder="e.g. Diwali carousel, 5 slides" />
        </div>
      )}
      <div className="grid grid-cols-2 gap-x-3 gap-y-4">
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
          <label className="label">{wf.label("campaign", "Campaign / series")}</label>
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
          <label className="label">{wf.label("assignees", "Assigned to")}</label>
          <PeopleSelect name="assignee_ids" people={team} value={assignees} onChange={touch(setAssignees)} disabled={lock} placeholder="Unassigned" />
        </div>
        <div>
          <label className="label">{wf.label("status", "Status")}</label>
          <select
            key={internal ? "internal" : "client"}
            {...(task
              ? {
                  value: statuses.some((s) => s.value === status) ? status : "todo",
                  disabled: quickPending,
                  onChange: (e: React.ChangeEvent<HTMLSelectElement>) => {
                    e.stopPropagation();
                    quickSave("status", e.target.value, status);
                  },
                }
              : { name: "status", defaultValue: "todo" })}
            className="input"
          >
            {statuses.map((s) => (
              <option key={s.value} value={s.value} disabled={!canSignOff && SIGN_OFF.has(s.value) && s.value !== task?.status}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
        {stages && (
        <div>
          <label className="label" htmlFor="task-stage">{wf.label("stage", "Stage")}</label>
          {task && !hasPriority(status) ? (
            <p className="flex h-[38px] items-center text-sm text-zinc-400">Hidden after sign-off</p>
          ) : (
          <select
            id="task-stage"
            {...(task
              ? {
                  value: stage,
                  disabled: quickPending,
                  onChange: (e: React.ChangeEvent<HTMLSelectElement>) => {
                    e.stopPropagation();
                    quickSave("stage", e.target.value, stage);
                  },
                }
              : { key: clientId, name: "stage", defaultValue: "" })}
            className="input"
          >
            <option value="">—</option>
            {stages.map((s) => (
              <option key={s.label}>{s.label}</option>
            ))}
          </select>
          )}
        </div>
        )}
        <div>
          <label className="label">{wf.label("priority", "Priority")}</label>
          {task && !hasPriority(status) ? (
            // Signed-off posts drop their priority; the saved value returns if the status moves back.
            <p className="flex h-[38px] items-center text-sm text-zinc-400">Hidden after sign-off</p>
          ) : (
          <select
            {...(task
              ? {
                  value: priority,
                  disabled: lock || quickPending,
                  onChange: (e: React.ChangeEvent<HTMLSelectElement>) => {
                    e.stopPropagation();
                    quickSave("priority", e.target.value, priority);
                  },
                }
              : { name: "priority", defaultValue: "medium" })}
            className="input"
          >
            {wf.prioritiesFor(task?.priority).map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
          )}
        </div>
        <div>
          <label className="label">{wf.label("deadline", "Deadline")}</label>
          <input type="date" name="deadline" disabled={lock} defaultValue={task?.deadline ?? ""} className="input" />
        </div>
        {!internal && (
          <>
        <div className={stages ? "col-span-2" : ""}>
          <label className="label">{wf.label("publish_date", "Publish date")}</label>
          <input type="date" name="publish_date" disabled={lock} defaultValue={task?.publish_date ?? ""} className="input" />
        </div>
        {show("platforms") && (
        <div className="col-span-2">
          <label className="label">{wf.label("platforms", "Platforms")}</label>
          <ChipSelect name="platforms" options={optionsOf("platform")} value={platforms} onChange={touch(setPlatforms)} disabled={lock} placeholder="Pick platforms" />
        </div>
        )}
        {show("format") && (
        <div>
          <label className="label">{wf.label("format", "Format")}</label>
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
          <label className="label">{wf.label("sizes", "Sizes")}</label>
          <ChipSelect name="sizes" options={optionsOf("size")} value={sizes} onChange={touch(setSizes)} disabled={lock} placeholder="9:16, 4:5…" colored={false} />
        </div>
        )}
          </>
        )}
        {show("tags") && (
        <div className="col-span-2">
          <label className="label">{wf.label("tags", "Tags")}</label>
          <ChipSelect name="tags" options={optionsOf("tag")} value={tags} onChange={touch(setTags)} disabled={lock} placeholder="Add tags" />
        </div>
        )}
        {show("reviewers") && (
        <div className="col-span-2">
          <label className="label">{wf.label("reviewers", "Reviewers")}</label>
          <PeopleSelect
            name="reviewer_ids"
            people={reviewerPool ? team.filter((p) => reviewerPool.includes(p.id) || reviewers.includes(p.id)) : team}
            value={reviewers}
            onChange={touch(setReviewers)}
            disabled={lock}
            placeholder="Who signs off internally"
          />
          {reviewerPool && <p className="mt-1 text-xs text-zinc-500">Only people whose role can review are listed.</p>}
        </div>
        )}
        {!internal && show("live_url") && (
        <div className="col-span-2">
          <label className="label">{wf.label("live_url", "Live post link")}</label>
          <input name="live_url" disabled={lock} defaultValue={task?.live_url ?? ""} placeholder="Paste the published URL" className="input" />
          {task?.live_url && (
            <a href={task.live_url} target="_blank" rel="noreferrer" className="mt-1.5 inline-block text-xs font-medium text-brand-600 hover:text-brand-700">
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
                edited();
              }}
            />
          </div>
        ))}
      </div>
      <input type="hidden" name="custom" value={JSON.stringify(custom)} />
      <div>
        <label className="label">{internal ? "Details" : wf.label("brief", "Brief")}</label>
        <textarea name="description" disabled={lock} rows={task ? 4 : 3} defaultValue={task?.description ?? ""} className="input" />
      </div>
      {!internal && !task && (
      <div>
        <label className="label">{wf.label("caption", "Copy + caption")}</label>
        <textarea name="caption" disabled={lock} rows={5} className="input" />
        <p className="mt-1.5 text-xs text-zinc-500">The client sees this once the post is sent to them.</p>
      </div>
      )}
      {lock && <p className="rounded-lg bg-zinc-50 p-3 text-xs text-zinc-600 ring-1 ring-zinc-200/60 ring-inset">Your role can change this task&apos;s status but not its details.</p>}
      {/* On an existing task, Send to client sits at the top of the page. */}
      {canSend && !internal && !task && <input type="hidden" name="client_visible_present" value="1" />}
      {!internal && !task && (
      <label className={`flex items-start gap-3 rounded-xl border border-amber-200/80 bg-amber-50/60 p-3.5 text-sm transition has-[:checked]:border-amber-300 has-[:checked]:bg-amber-50 ${canSend ? "cursor-pointer" : "opacity-60"}`}>
        <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-amber-100 text-amber-700">
          <Send className="h-4 w-4" />
        </span>
        <span className="flex-1">
          <span className="font-semibold text-zinc-900">Send to client</span>
          <span className="mt-0.5 block text-xs leading-relaxed text-zinc-600">
            {canSend
              ? "Shows this post, its caption, deliverables and the client board in the client\u2019s portal. Client files, attachments and links stay internal."
              : "Your role can\u2019t send posts to the client. Ask someone who can."}
          </span>
        </span>
        <input type="checkbox" name="client_visible" disabled={!canSend} defaultChecked={false} className="peer sr-only" />
        <span className="relative mt-1.5 h-5 w-9 shrink-0 rounded-full bg-zinc-300 transition after:absolute after:left-0.5 after:top-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:shadow after:transition peer-checked:bg-amber-500 peer-checked:after:translate-x-4 peer-focus-visible:ring-2 peer-focus-visible:ring-brand-500 peer-focus-visible:ring-offset-2" />
      </label>
      )}
      {(!task || (canDelete && task)) && (
      <div className="-mx-5 -mb-5 flex flex-wrap items-center gap-2 rounded-b-xl border-t border-zinc-100 bg-zinc-50/60 px-5 py-3.5">
        {!task && (
          <button disabled={pending} className="btn">
            {pending ? "Saving…" : "Create task"}
          </button>
        )}
        {!task && error && <span className="text-sm text-rose-600">{error}</span>}
        {task && canDelete && (
          <button
            type="button"
            className="btn-danger ml-auto"
            disabled={pending}
            onClick={() => {
              if (!confirm("Delete this task and all its files and comments?")) return;
              auto.cancel();
              start(async () => {
                const r = await deleteTask(task.id);
                if (r && "error" in r && r.error) setError(r.error);
              });
            }}
          >
            <Trash2 className="h-4 w-4" /> Delete
          </button>
        )}
      </div>
      )}
    </form>
  );

  if (!task) return form;
  return (
    <>
      <div className="card-header gap-3">
        {heading}
        <SaveIndicator
          state={quickPending ? "saving" : auto.state === "error" || !error ? auto.state : "error"}
          error={auto.error ?? error}
          onRetry={() => void auto.flush()}
          note={quickNote}
          className="ml-auto"
        />
      </div>
      <div className="p-5">{form}</div>
    </>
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
  if (!editable) return <h1 className="py-0.5 text-2xl font-semibold tracking-tight text-zinc-950 sm:text-[28px]">{task.title}</h1>;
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
      className="-mx-1 w-full rounded-lg border border-transparent bg-transparent px-1 py-0.5 text-2xl font-semibold tracking-tight text-zinc-950 outline-none transition hover:border-zinc-200 hover:bg-white focus:border-brand-400 focus:bg-white focus:ring-4 focus:ring-brand-500/10 sm:text-[28px]"
    />
  );
}
