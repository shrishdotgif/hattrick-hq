"use client";

import { useState, useTransition } from "react";
import {
  addField, addOption, deleteField, deleteOption, renameOption, reorderFields, reorderOptions, setOptionColor, updateField,
} from "@/app/actions/fields";
import { FIELD_TYPES, OPTION_COLORS, OPTION_KINDS, optionColor } from "@/lib/constants";
import type { OptionKind, TaskField, TaskFieldType, TaskOption } from "@/lib/types";
import { WorkflowAdmin } from "./workflow-admin";

function useRun() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<{ error?: string } | { ok: true }>, after?: () => void) =>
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

function move<T>(list: T[], i: number, by: number) {
  const j = i + by;
  if (j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

type Board = { id: string; name: string };

/**
 * Admin › Task fields. "All boards" edits the workspace pick-lists and custom fields every client
 * starts with; picking a client edits the options and fields only that client's board has.
 * Turning workspace fields on or off per client stays on each client's Fields tab.
 */
export function FieldsAdmin({ options, fields, clients = [] }: { options: TaskOption[]; fields: TaskField[]; clients?: Board[] }) {
  const migrated = !options.some((o) => o.id.startsWith("default-"));
  const [board, setBoard] = useState("");
  const client = clients.find((c) => c.id === board) ?? null;
  const ownCount = (id: string) => options.filter((o) => o.client_id === id && o.kind !== "campaign").length + fields.filter((f) => f.client_id === id && !f.archived).length;
  const scopedOptions = options.filter((o) => (client ? o.client_id === client.id : !o.client_id));
  const scopedFields = fields.filter((f) => (client ? f.client_id === client.id : !f.client_id));
  const kinds = client ? [...OPTION_KINDS.filter((k) => k.value !== "category"), CAMPAIGN_KIND] : OPTION_KINDS;
  return (
    <div className="space-y-6">
      {!migrated && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Task fields need a one-time database update before they can be edited: run supabase/migrations/0005_task_fields.sql, 0006_internal_tasks.sql and 0007_client_fields.sql in the Supabase SQL Editor.
        </p>
      )}
      <div className="card flex flex-wrap items-center gap-3 p-4">
        <label className="text-sm font-medium text-zinc-700" htmlFor="fields-board">Editing</label>
        <select id="fields-board" value={board} onChange={(e) => setBoard(e.target.value)} className="input !w-auto min-w-56 !py-1.5">
          <option value="">All boards (workspace)</option>
          {clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} board{ownCount(c.id) ? ` · ${ownCount(c.id)} own` : ""}
            </option>
          ))}
        </select>
        <p className="min-w-60 flex-1 text-sm text-zinc-500">
          {client ? (
            <>
              Options and fields only {client.name} has. To turn workspace fields or options on or off for {client.name}, use its{" "}
              <a href={`/clients/${client.id}?view=fields`} className="font-medium text-brand-700 hover:underline">Fields tab</a>.
            </>
          ) : (
            "What every board starts with. Each client can turn these off, or add its own, on its Fields tab."
          )}
        </p>
      </div>
      {!client && <WorkflowAdmin />}
      <section className="space-y-2" key={`lists-${board}`}>
        <h2 className="section-title">Pick-lists{client ? ` · ${client.name} only` : ""}</h2>
        <p className="text-sm text-zinc-500">
          Renaming an option renames it on every task that uses it{client ? ` for ${client.name}` : ""}. Removing one leaves it on the tasks that already have it.
        </p>
        <div className="grid gap-4 md:grid-cols-2">
          {kinds.map((k) => (
            <OptionList
              key={k.value}
              kind={k.value}
              title={k.label}
              hint={client && k.value === "stage" ? `Set the order on ${client.name}'s Fields tab.` : k.hint}
              fixedOrder={!!client && k.value === "stage"}
              clientId={client?.id ?? null}
              options={scopedOptions.filter((o) => o.kind === k.value)}
              disabled={!migrated}
            />
          ))}
        </div>
      </section>
      <CustomFields key={`fields-${board}`} fields={scopedFields} clientId={client?.id ?? null} clientName={client?.name} disabled={!migrated} />
    </div>
  );
}

const CAMPAIGN_KIND = { value: "campaign" as OptionKind, label: "Campaigns", hint: "Suggested in Campaign on this client's tasks." };

function OptionList({ kind, title, hint, options, disabled, clientId = null, fixedOrder = false }: { kind: OptionKind; title: string; hint: string; options: TaskOption[]; disabled: boolean; clientId?: string | null; /** No arrows: a client orders its stages on its Fields tab. */ fixedOrder?: boolean }) {
  const { pending, error, run } = useRun();
  const [label, setLabel] = useState("");
  return (
    <div className="card p-4">
      <h3 className="font-medium">{title}</h3>
      <p className="mb-3 text-xs text-zinc-500">{hint}</p>
      <div className="space-y-1">
        {options.length === 0 && <p className="text-sm text-zinc-400">None yet.</p>}
        {options.map((o, i) => (
          <OptionRow
            key={o.id}
            option={o}
            disabled={disabled || pending}
            onUp={!fixedOrder && i > 0 ? () => run(() => reorderOptions(move(options, i, -1).map((x) => x.id))) : undefined}
            onDown={!fixedOrder && i < options.length - 1 ? () => run(() => reorderOptions(move(options, i, 1).map((x) => x.id))) : undefined}
            run={run}
          />
        ))}
      </div>
      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => addOption(kind, label, clientId), () => setLabel(""));
        }}
      >
        <input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={kind === "campaign" ? 80 : 40} placeholder={`Add to ${title.toLowerCase()}`} className="input !py-1.5" disabled={disabled} />
        <button className="btn !py-1.5" disabled={disabled || pending || !label.trim()}>
          Add
        </button>
      </form>
      {error && <p className="mt-2 text-xs text-rose-600">{error}</p>}
    </div>
  );
}

export function OptionRow({
  option,
  disabled,
  onUp,
  onDown,
  run,
}: {
  option: TaskOption;
  disabled: boolean;
  onUp?: () => void;
  onDown?: () => void;
  run: ReturnType<typeof useRun>["run"];
}) {
  const [name, setName] = useState(option.label);
  const [colors, setColors] = useState(false);
  return (
    <div className="group flex items-center gap-2 rounded-lg px-1 py-1 hover:bg-zinc-50">
      <div className="relative">
        <button
          type="button"
          disabled={disabled}
          onClick={() => setColors((c) => !c)}
          className={`chip ${optionColor(option.label, option.color)}`}
          title="Change colour"
        >
          {option.label}
        </button>
        {colors && (
          <div className="absolute left-0 z-20 mt-1 flex w-56 flex-wrap gap-1 rounded-lg border border-zinc-200 bg-white p-2 shadow-pop">
            {Object.entries(OPTION_COLORS).map(([key, cls]) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setColors(false);
                  run(() => setOptionColor(option.id, key));
                }}
                className={`chip ${cls}`}
              >
                {key}
              </button>
            ))}
            <button
              type="button"
              className="chip bg-white text-zinc-500 ring-1 ring-zinc-200"
              onClick={() => {
                setColors(false);
                run(() => setOptionColor(option.id, null));
              }}
            >
              auto
            </button>
          </div>
        )}
      </div>
      <input
        value={name}
        disabled={disabled}
        maxLength={40}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => name.trim() && name !== option.label && run(() => renameOption(option.id, name))}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        aria-label={`Rename ${option.label}`}
        className="min-w-0 flex-1 rounded border border-transparent bg-transparent px-1.5 py-0.5 text-sm outline-none hover:border-zinc-200 focus:border-brand-400 focus:bg-white"
      />
      <span className="flex gap-0.5 text-zinc-400 opacity-0 max-md:opacity-100 group-hover:opacity-100 group-focus-within:opacity-100">
        <button type="button" disabled={disabled || !onUp} onClick={onUp} className="rounded px-1 hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-30" aria-label="Move up">
          ↑
        </button>
        <button type="button" disabled={disabled || !onDown} onClick={onDown} className="rounded px-1 hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-30" aria-label="Move down">
          ↓
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => confirm(`Remove "${option.label}" from the list? Tasks that already use it keep it.`) && run(() => deleteOption(option.id))}
          className="rounded px-1 hover:bg-rose-50 hover:text-rose-600"
          aria-label={`Remove ${option.label}`}
        >
          ×
        </button>
      </span>
    </div>
  );
}

const hasOptions = (t: TaskFieldType) => t === "select" || t === "multi_select";

function CustomFields({ fields, disabled, clientId = null, clientName }: { fields: TaskField[]; disabled: boolean; clientId?: string | null; clientName?: string }) {
  const { pending, error, run } = useRun();
  const [name, setName] = useState("");
  const [type, setType] = useState<TaskFieldType>("text");
  const [opts, setOpts] = useState("");
  const live = fields.filter((f) => !f.archived);
  const archived = fields.filter((f) => f.archived);
  return (
    <section className="space-y-2">
      <h2 className="section-title">Custom fields</h2>
      <p className="text-sm text-zinc-500">
        {clientName
          ? `Extra fields only on ${clientName} tasks. Only the team sees them. Archiving a field takes it off tasks but keeps its values, so you can restore it.`
          : "Extra fields shown on every client\u2019s tasks, below the built-in ones. A client can turn one off on its Fields tab. Only the team sees them. Archiving a field takes it off tasks but keeps its values, so you can restore it."}
      </p>
      <div className="card divide-y divide-zinc-100">
        {live.length === 0 && <p className="p-4 text-sm text-zinc-400">No custom fields yet.</p>}
        {live.map((f, i) => (
          <FieldRow
            key={f.id}
            field={f}
            disabled={disabled || pending}
            run={run}
            onUp={i > 0 ? () => run(() => reorderFields(move(live, i, -1).map((x) => x.id))) : undefined}
            onDown={i < live.length - 1 ? () => run(() => reorderFields(move(live, i, 1).map((x) => x.id))) : undefined}
          />
        ))}
      </div>
      <form
        className="card space-y-3 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          run(
            () => addField({ name, type, options: opts.split(/\n|,/), clientId }),
            () => {
              setName("");
              setOpts("");
              setType("text");
            },
          );
        }}
      >
        <h3 className="font-medium">{clientName ? `Add a field for ${clientName}` : "Add a field to every board"}</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="new-field-name">Name</label>
            <input id="new-field-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="e.g. Music track" className="input" disabled={disabled} />
          </div>
          <div>
            <label className="label" htmlFor="new-field-type">Type</label>
            <select id="new-field-type" value={type} onChange={(e) => setType(e.target.value as TaskFieldType)} className="input" disabled={disabled}>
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
            <label className="label" htmlFor="new-field-options">Options, one per line</label>
            <textarea id="new-field-options" value={opts} onChange={(e) => setOpts(e.target.value)} rows={4} className="input" placeholder={"Round 1\nRound 2\nFinal"} disabled={disabled} />
          </div>
        )}
        <button className="btn" disabled={disabled || pending || !name.trim()}>
          Add field
        </button>
      </form>
      {error && <p className="text-sm text-rose-600">{error}</p>}
      {archived.length > 0 && (
        <div className="space-y-1 pt-2">
          <h3 className="text-sm font-medium text-zinc-600">Archived fields</h3>
          {archived.map((f) => (
            <div key={f.id} className="flex items-center gap-3 text-sm text-zinc-600">
              <span className="flex-1">
                {f.name} <span className="text-xs text-zinc-400">· {FIELD_TYPES.find((t) => t.value === f.type)?.label}</span>
              </span>
              <button type="button" className="btn-ghost" disabled={disabled || pending} onClick={() => run(() => updateField(f.id, { archived: false }))}>
                Restore
              </button>
              <button
                type="button"
                className="btn-ghost text-rose-600"
                disabled={disabled || pending}
                onClick={() => confirm(`Delete "${f.name}" for good? Its values on tasks can't be brought back.`) && run(() => deleteField(f.id))}
              >
                Delete
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function FieldRow({
  field,
  disabled,
  run,
  onUp,
  onDown,
}: {
  field: TaskField;
  disabled: boolean;
  run: ReturnType<typeof useRun>["run"];
  onUp?: () => void;
  onDown?: () => void;
}) {
  const [name, setName] = useState(field.name);
  const [opts, setOpts] = useState(field.options.join("\n"));
  const [editing, setEditing] = useState(false);
  return (
    <div className="p-3">
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={name}
          disabled={disabled}
          maxLength={40}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => name.trim() && name !== field.name && run(() => updateField(field.id, { name }))}
          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
          aria-label={`Rename ${field.name}`}
          className="min-w-0 flex-1 rounded border border-transparent bg-transparent px-1.5 py-1 text-sm font-medium outline-none hover:border-zinc-200 focus:border-brand-400 focus:bg-white"
        />
        <span className="chip bg-zinc-100 text-zinc-600">{FIELD_TYPES.find((t) => t.value === field.type)?.label}</span>
        {hasOptions(field.type) && (
          <button type="button" className="btn-ghost" onClick={() => setEditing((e) => !e)}>
            {editing ? "Close" : `${field.options.length} options`}
          </button>
        )}
        <button type="button" disabled={disabled || !onUp} onClick={onUp} className="btn-ghost disabled:opacity-30" aria-label="Move up">
          ↑
        </button>
        <button type="button" disabled={disabled || !onDown} onClick={onDown} className="btn-ghost disabled:opacity-30" aria-label="Move down">
          ↓
        </button>
        <button type="button" disabled={disabled} className="btn-ghost" onClick={() => run(() => updateField(field.id, { archived: true }))}>
          Archive
        </button>
      </div>
      {editing && (
        <div className="mt-2 space-y-2 pl-1.5">
          <label className="label" htmlFor={`opts-${field.id}`}>Options, one per line</label>
          <textarea id={`opts-${field.id}`} value={opts} onChange={(e) => setOpts(e.target.value)} rows={4} className="input" disabled={disabled} />
          <button type="button" className="btn !py-1.5" disabled={disabled} onClick={() => run(() => updateField(field.id, { options: opts.split("\n") }), () => setEditing(false))}>
            Save options
          </button>
        </div>
      )}
    </div>
  );
}
