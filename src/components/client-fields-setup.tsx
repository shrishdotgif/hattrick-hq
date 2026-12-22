"use client";

import { useState, useTransition } from "react";
import { GripVertical } from "lucide-react";
import {
  addField, addOption, copyClientSetup, deleteField, deleteOption, renameOption, resetClientSetup, setClientShows, setStageOrder, updateField,
} from "@/app/actions/fields";
import { FIELD_TYPES, OPTION_KINDS, optionColor } from "@/lib/constants";
import { ALWAYS_ON, OPTIONAL_BUILTINS, orderStages } from "@/lib/field-setup";
import { useWorkflow } from "./workflow-provider";
import { OptionRow } from "./fields-admin";
import type { ClientFieldSetup, OptionKind, TaskField, TaskFieldType, TaskOption } from "@/lib/types";

type Result = { error?: string } | { ok: true };

function useRun() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<Result>, after?: () => void) =>
    start(async () => {
      const r = await fn();
      if ("error" in r && r.error) setError(r.error);
      else {
        setError(null);
        after?.();
      }
    });
  return { pending, error, run };
}

type Run = ReturnType<typeof useRun>["run"];

function Switch({ on, label, disabled, onChange }: { on: boolean; label: string; disabled: boolean; onChange: (on: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${on ? "bg-brand-600" : "bg-zinc-300"}`}
    >
      <span className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${on ? "translate-x-[18px]" : "translate-x-0.5"}`} />
    </button>
  );
}

const hasOptions = (t: TaskFieldType) => t === "select" || t === "multi_select";
const typeLabel = (t: TaskFieldType) => FIELD_TYPES.find((x) => x.value === t)?.label ?? t;

export function ClientFieldsSetup({
  client,
  clients,
  options,
  fields,
  setup,
  canEdit,
}: {
  client: { id: string; name: string };
  clients: { id: string; name: string }[];
  options: TaskOption[];
  fields: TaskField[];
  setup: ClientFieldSetup | null;
  canEdit: boolean;
}) {
  const wf = useWorkflow();
  const offEverywhere = new Set(wf.raw.hiddenBuiltins);
  const { pending, error, run } = useRun();
  const [copyFrom, setCopyFrom] = useState("");
  const migrated = !options.some((o) => o.id.startsWith("default-"));
  const disabled = !canEdit || !migrated || pending;
  const hidden = {
    hidden_builtins: new Set(setup?.hidden_builtins ?? []),
    hidden_options: new Set(setup?.hidden_options ?? []),
    hidden_fields: new Set(setup?.hidden_fields ?? []),
  };
  const toggle = (list: keyof typeof hidden, id: string) => (on: boolean) => run(() => setClientShows(client.id, list, id, on));
  const only = `${client.name} only`;

  return (
    <div className="space-y-6">
      {!migrated && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Client fields need a one-time database update: run supabase/migrations/0005_task_fields.sql, 0006_internal_tasks.sql and 0007_client_fields.sql in the Supabase SQL Editor.
        </p>
      )}

      <div className="card flex flex-wrap items-center gap-3 p-4">
        <div className="min-w-0 flex-1">
          <p className="font-medium">
            {setup ? (
              <>
                <span className="chip mr-2 bg-violet-100 text-violet-800">Customised</span>
                {client.name} has its own setup
              </>
            ) : (
              <>
                <span className="chip mr-2 bg-zinc-100 text-zinc-600">Workspace setup</span>
                {client.name} uses every workspace field
              </>
            )}
          </p>
          <p className="mt-1 text-sm text-zinc-500">
            Turning something off hides it on this client&apos;s tasks and filters. Values already on tasks are kept. Only the team sees this tab.
          </p>
          {!canEdit && <p className="mt-1 text-sm text-zinc-500">You can look, but your role can&apos;t change this client&apos;s fields.</p>}
        </div>
        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            {clients.length > 0 && (
              <form
                className="flex items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  const from = clients.find((c) => c.id === copyFrom);
                  if (from && confirm(`Copy ${from.name}'s setup to ${client.name}? This replaces what ${client.name} has turned off, and adds ${from.name}'s own options and fields.`))
                    run(() => copyClientSetup(client.id, copyFrom), () => setCopyFrom(""));
                }}
              >
                <select value={copyFrom} onChange={(e) => setCopyFrom(e.target.value)} className="input !w-auto !py-1.5" disabled={disabled} aria-label="Copy setup from">
                  <option value="">Copy setup from…</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <button className="btn-ghost" disabled={disabled || !copyFrom}>
                  Copy
                </button>
              </form>
            )}
            {setup && (
              <button
                type="button"
                className="btn-ghost"
                disabled={disabled}
                onClick={() => confirm(`Turn every workspace field and option back on for ${client.name}? Its own options and fields stay; its stage order goes back to the workspace one.`) && run(() => resetClientSetup(client.id))}
              >
                Reset to workspace setup
              </button>
            )}
          </div>
        )}
      </div>
      {error && <p className="text-sm text-rose-600">{error}</p>}

      <section className="space-y-2">
        <h2 className="section-title">Fields on {client.name} tasks</h2>
        <div className="card divide-y divide-zinc-100">
          {OPTIONAL_BUILTINS.map((b) => (
            <label key={b.key} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
              <span>{wf.label(b.key, b.label)}</span>
              {offEverywhere.has(b.key) ? (
                <span className="text-xs text-zinc-400">Off on every board (Task fields)</span>
              ) : (
                <Switch on={!hidden.hidden_builtins.has(b.key)} label={`Show ${wf.label(b.key, b.label)}`} disabled={disabled} onChange={toggle("hidden_builtins", b.key)} />
              )}
            </label>
          ))}
        </div>
        <p className="text-xs text-zinc-500">Always on: {ALWAYS_ON.join(", ")}.</p>
      </section>

      <CustomFields client={client} fields={fields} hidden={hidden.hidden_fields} only={only} disabled={disabled} run={run} toggle={(id) => toggle("hidden_fields", id)} />

      <section className="space-y-2">
        <h2 className="section-title">Pick-lists</h2>
        <p className="text-sm text-zinc-500">
          Turn off workspace options {client.name} never uses, or add options just for {client.name}. Admins edit workspace options, and every board&apos;s own options, under Admin › Task fields.
        </p>
        <div className="grid gap-4 md:grid-cols-2">
          <StageList
            client={client}
            only={only}
            title={wf.label("stage", "Stage") === "Stage" ? "Stages" : wf.label("stage", "Stage")}
            stages={orderStages(options.filter((o) => o.kind === "stage"), setup?.stage_order)}
            hidden={hidden.hidden_options}
            off={hidden.hidden_builtins.has("stage") || offEverywhere.has("stage")}
            disabled={disabled}
            run={run}
            toggle={(id) => toggle("hidden_options", id)}
          />
          {OPTION_KINDS.filter((k) => k.value !== "category" && k.value !== "stage").map((k) => (
            <PickList
              key={k.value}
              kind={k.value}
              title={k.label}
              client={client}
              only={only}
              options={options.filter((o) => o.kind === k.value)}
              hidden={hidden.hidden_options}
              builtinOff={hidden.hidden_builtins.has(k.value === "platform" ? "platforms" : k.value === "size" ? "sizes" : k.value === "tag" ? "tags" : "format")}
              disabled={disabled}
              run={run}
              toggle={(id) => toggle("hidden_options", id)}
            />
          ))}
        </div>
      </section>

      <Campaigns client={client} campaigns={options.filter((o) => o.kind === "campaign")} off={hidden.hidden_builtins.has("campaign")} disabled={disabled} run={run} />
    </div>
  );
}

/** This client's stages in one ordered list: workspace ones to switch on or off, and its own. */
function StageList({
  client,
  only,
  title,
  stages,
  hidden,
  off,
  disabled,
  run,
  toggle,
}: {
  client: { id: string; name: string };
  only: string;
  title: string;
  stages: TaskOption[];
  hidden: Set<string>;
  off: boolean;
  disabled: boolean;
  run: Run;
  toggle: (id: string) => (on: boolean) => void;
}) {
  const [label, setLabel] = useState("");
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  /** Moves one stage to where another is. */
  function place(id: string, to: number) {
    const ids = stages.map((s) => s.id);
    const from = ids.indexOf(id);
    if (from < 0 || to < 0 || to >= ids.length || from === to) return;
    ids.splice(to, 0, ...ids.splice(from, 1));
    run(() => setStageOrder(client.id, ids));
  }
  const arrow = "rounded px-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-30";
  return (
    <div className={`card min-w-0 p-4 ${off ? "opacity-60" : ""}`}>
      <h3 className="font-medium">{title}</h3>
      <p className="text-xs text-zinc-500">
        {off ? `This field is turned off for ${client.name}.` : "The creative step a task is at, in order. Drag or use the arrows to reorder."}
      </p>
      <div className="mt-2 space-y-1">
        {stages.length === 0 && <p className="text-sm text-zinc-400">None yet.</p>}
        {stages.map((o, i) => {
          const up = i > 0 ? () => place(o.id, i - 1) : undefined;
          const down = i < stages.length - 1 ? () => place(o.id, i + 1) : undefined;
          return (
            <div
              key={o.id}
              onDragOver={(e) => {
                if (!dragging) return;
                e.preventDefault();
                setOver(o.id);
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragging) place(dragging, i);
                setDragging(null);
                setOver(null);
              }}
              className={`group flex items-center gap-1 rounded-lg ${dragging === o.id ? "opacity-40" : ""} ${over === o.id && dragging !== o.id ? "bg-brand-50 ring-1 ring-brand-200" : ""}`}
            >
              <span
                draggable={!disabled}
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("text/plain", o.id);
                  setDragging(o.id);
                }}
                onDragEnd={() => {
                  setDragging(null);
                  setOver(null);
                }}
                className={`hidden shrink-0 text-zinc-300 md:block ${disabled ? "" : "cursor-grab hover:text-zinc-500"}`}
                aria-hidden
              >
                <GripVertical className="h-4 w-4" />
              </span>
              {o.client_id ? (
                <>
                  <div className="min-w-0 flex-1">
                    <OptionRow option={o} disabled={disabled} run={run} onUp={up} onDown={down} />
                  </div>
                  <span className="shrink-0 text-xs text-violet-700 max-md:hidden">{only}</span>
                </>
              ) : (
                <div className="flex min-w-0 flex-1 items-center gap-2 px-1 py-1">
                  <span className={`chip ${optionColor(o.label, o.color)} ${hidden.has(o.id) ? "line-through opacity-40" : ""}`}>{o.label}</span>
                  <span className="ml-auto flex gap-0.5 opacity-0 max-md:opacity-100 group-focus-within:opacity-100 group-hover:opacity-100">
                    <button type="button" disabled={disabled || !up} onClick={up} className={arrow} aria-label={`Move ${o.label} up`}>
                      ↑
                    </button>
                    <button type="button" disabled={disabled || !down} onClick={down} className={arrow} aria-label={`Move ${o.label} down`}>
                      ↓
                    </button>
                  </span>
                  <Switch on={!hidden.has(o.id)} label={`Use ${o.label}`} disabled={disabled} onChange={toggle(o.id)} />
                </div>
              )}
            </div>
          );
        })}
      </div>
      {!disabled && (
        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => addOption("stage", label, client.id), () => setLabel(""));
          }}
        >
          <input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={40} placeholder={`Add for ${client.name}, e.g. Storyboard`} className="input !py-1.5" />
          <button className="btn !py-1.5" disabled={!label.trim()}>
            Add
          </button>
        </form>
      )}
    </div>
  );
}

function PickList({
  kind,
  title,
  client,
  only,
  options,
  hidden,
  builtinOff,
  disabled,
  run,
  toggle,
}: {
  kind: OptionKind;
  title: string;
  client: { id: string; name: string };
  only: string;
  options: TaskOption[];
  hidden: Set<string>;
  builtinOff: boolean;
  disabled: boolean;
  run: Run;
  toggle: (id: string) => (on: boolean) => void;
}) {
  const [label, setLabel] = useState("");
  const shared = options.filter((o) => !o.client_id);
  const own = options.filter((o) => o.client_id);
  return (
    <div className={`card p-4 ${builtinOff ? "opacity-60" : ""}`}>
      <h3 className="font-medium">{title}</h3>
      {builtinOff && <p className="text-xs text-zinc-500">This field is turned off for {client.name}.</p>}
      <div className="mt-2 space-y-1">
        {options.length === 0 && <p className="text-sm text-zinc-400">None yet.</p>}
        {shared.map((o) => (
          <label key={o.id} className="flex items-center justify-between gap-2 rounded-lg px-1 py-1 hover:bg-zinc-50">
            <span className={`chip ${optionColor(o.label, o.color)} ${hidden.has(o.id) ? "opacity-40 line-through" : ""}`}>{o.label}</span>
            <Switch on={!hidden.has(o.id)} label={`Use ${o.label}`} disabled={disabled} onChange={toggle(o.id)} />
          </label>
        ))}
        {own.map((o) => (
          <div key={o.id} className="flex items-center gap-1">
            <div className="min-w-0 flex-1">
              <OptionRow option={o} disabled={disabled} run={run} />
            </div>
            <span className="shrink-0 text-xs text-violet-700">{only}</span>
          </div>
        ))}
      </div>
      {!disabled && (
        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => addOption(kind, label, client.id), () => setLabel(""));
          }}
        >
          <input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={40} placeholder={`Add for ${client.name}`} className="input !py-1.5" />
          <button className="btn !py-1.5" disabled={!label.trim()}>
            Add
          </button>
        </form>
      )}
    </div>
  );
}

function Campaigns({
  client,
  campaigns,
  off,
  disabled,
  run,
}: {
  client: { id: string; name: string };
  campaigns: TaskOption[];
  off: boolean;
  disabled: boolean;
  run: Run;
}) {
  const [label, setLabel] = useState("");
  return (
    <section className={`space-y-2 ${off ? "opacity-60" : ""}`}>
      <h2 className="section-title">Campaigns</h2>
      <p className="text-sm text-zinc-500">
        {off
          ? `Campaign is turned off for ${client.name}.`
          : `Suggested when someone fills in Campaign on ${client.name} tasks. New ones typed on a task are added here. Renaming one renames it on every task.`}
      </p>
      <div className="card divide-y divide-zinc-100">
        {campaigns.length === 0 && <p className="p-4 text-sm text-zinc-400">No campaigns yet.</p>}
        {campaigns.map((c) => (
          <CampaignRow key={c.id} campaign={c} disabled={disabled} run={run} />
        ))}
        {!disabled && (
          <form
            className="flex gap-2 p-3"
            onSubmit={(e) => {
              e.preventDefault();
              run(() => addOption("campaign", label, client.id), () => setLabel(""));
            }}
          >
            <input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={80} placeholder="e.g. Diwali 2026" className="input !py-1.5" />
            <button className="btn !py-1.5" disabled={!label.trim()}>
              Add
            </button>
          </form>
        )}
      </div>
    </section>
  );
}

function CampaignRow({ campaign, disabled, run }: { campaign: TaskOption; disabled: boolean; run: Run }) {
  const [name, setName] = useState(campaign.label);
  return (
    <div className="flex items-center gap-2 px-3 py-1.5">
      <input
        value={name}
        disabled={disabled}
        maxLength={80}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => name.trim() && name !== campaign.label && run(() => renameOption(campaign.id, name))}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        aria-label={`Rename ${campaign.label}`}
        className="min-w-0 flex-1 rounded border border-transparent bg-transparent px-1.5 py-1 text-sm outline-none hover:border-zinc-200 focus:border-brand-400 focus:bg-white disabled:hover:border-transparent"
      />
      {!disabled && (
        <button
          type="button"
          onClick={() => confirm(`Remove "${campaign.label}" from the list? Tasks that already use it keep it.`) && run(() => deleteOption(campaign.id))}
          className="rounded px-1.5 text-zinc-400 hover:bg-rose-50 hover:text-rose-600"
          aria-label={`Remove ${campaign.label}`}
        >
          ×
        </button>
      )}
    </div>
  );
}

function CustomFields({
  client,
  fields,
  hidden,
  only,
  disabled,
  run,
  toggle,
}: {
  client: { id: string; name: string };
  fields: TaskField[];
  hidden: Set<string>;
  only: string;
  disabled: boolean;
  run: Run;
  toggle: (id: string) => (on: boolean) => void;
}) {
  const [name, setName] = useState("");
  const [type, setType] = useState<TaskFieldType>("text");
  const [opts, setOpts] = useState("");
  const [adding, setAdding] = useState(false);
  const shared = fields.filter((f) => !f.client_id && !f.archived);
  const own = fields.filter((f) => f.client_id && !f.archived);
  const archived = fields.filter((f) => f.client_id && f.archived);
  return (
    <section className="space-y-2">
      <h2 className="section-title">Custom fields</h2>
      <div className="card divide-y divide-zinc-100">
        {shared.length + own.length === 0 && <p className="p-4 text-sm text-zinc-400">No custom fields yet.</p>}
        {shared.map((f) => (
          <label key={f.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
            <span>
              {f.name} <span className="text-xs text-zinc-400">· {typeLabel(f.type)}</span>
            </span>
            <Switch on={!hidden.has(f.id)} label={`Show ${f.name}`} disabled={disabled} onChange={toggle(f.id)} />
          </label>
        ))}
        {own.map((f) => (
          <OwnFieldRow key={f.id} field={f} only={only} disabled={disabled} run={run} />
        ))}
        {!disabled &&
          (adding ? (
            <form
              className="space-y-3 p-4"
              onSubmit={(e) => {
                e.preventDefault();
                run(
                  () => addField({ name, type, options: opts.split(/\n|,/), clientId: client.id }),
                  () => {
                    setName("");
                    setOpts("");
                    setType("text");
                    setAdding(false);
                  },
                );
              }}
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="label" htmlFor="client-field-name">Name</label>
                  <input id="client-field-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="e.g. Store location" className="input" />
                </div>
                <div>
                  <label className="label" htmlFor="client-field-type">Type</label>
                  <select id="client-field-type" value={type} onChange={(e) => setType(e.target.value as TaskFieldType)} className="input">
                    {FIELD_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              {hasOptions(type) && (
                <div>
                  <label className="label" htmlFor="client-field-options">Options, one per line</label>
                  <textarea id="client-field-options" value={opts} onChange={(e) => setOpts(e.target.value)} rows={4} className="input" />
                </div>
              )}
              <div className="flex gap-2">
                <button className="btn" disabled={!name.trim()}>
                  Add field
                </button>
                <button type="button" className="btn-ghost" onClick={() => setAdding(false)}>
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <button type="button" className="w-full px-4 py-2.5 text-left text-sm font-medium text-zinc-600 hover:bg-zinc-50" onClick={() => setAdding(true)}>
              + Add a field just for {client.name}
            </button>
          ))}
      </div>
      {archived.length > 0 && (
        <div className="space-y-1 pt-1">
          <h3 className="text-sm font-medium text-zinc-600">Archived {client.name} fields</h3>
          {archived.map((f) => (
            <div key={f.id} className="flex items-center gap-3 text-sm text-zinc-600">
              <span className="flex-1">
                {f.name} <span className="text-xs text-zinc-400">· {typeLabel(f.type)}</span>
              </span>
              {!disabled && (
                <>
                  <button type="button" className="btn-ghost" onClick={() => run(() => updateField(f.id, { archived: false }))}>
                    Restore
                  </button>
                  <button
                    type="button"
                    className="btn-ghost text-rose-600"
                    onClick={() => confirm(`Delete "${f.name}" for good? Its values on tasks can't be brought back.`) && run(() => deleteField(f.id))}
                  >
                    Delete
                  </button>
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function OwnFieldRow({ field, only, disabled, run }: { field: TaskField; only: string; disabled: boolean; run: Run }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(field.name);
  const [opts, setOpts] = useState(field.options.join("\n"));
  return (
    <div className="px-4 py-2.5 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex min-w-0 flex-1 items-center gap-1">
          <input
            value={name}
            disabled={disabled}
            maxLength={40}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => name.trim() && name !== field.name && run(() => updateField(field.id, { name }))}
            onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
            aria-label={`Rename ${field.name}`}
            className="min-w-0 flex-1 rounded border border-transparent bg-transparent px-1.5 py-1 text-sm outline-none hover:border-zinc-200 focus:border-brand-400 focus:bg-white disabled:hover:border-transparent"
          />
          <span className="shrink-0 text-xs text-zinc-400">· {typeLabel(field.type)}</span> <span className="shrink-0 text-xs text-violet-700">· {only}</span>
        </span>
        {!disabled && hasOptions(field.type) && (
          <button type="button" className="btn-ghost" onClick={() => setEditing((e) => !e)}>
            {editing ? "Close" : `${field.options.length} options`}
          </button>
        )}
        {!disabled && (
          <button type="button" className="btn-ghost" onClick={() => run(() => updateField(field.id, { archived: true }))}>
            Archive
          </button>
        )}
      </div>
      {editing && (
        <div className="mt-2 space-y-2">
          <textarea value={opts} onChange={(e) => setOpts(e.target.value)} rows={4} className="input" aria-label={`${field.name} options, one per line`} />
          <button type="button" className="btn !py-1.5" onClick={() => run(() => updateField(field.id, { options: opts.split("\n") }), () => setEditing(false))}>
            Save options
          </button>
        </div>
      )}
    </div>
  );
}
