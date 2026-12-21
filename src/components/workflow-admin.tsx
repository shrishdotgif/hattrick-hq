"use client";

import { useState, useTransition } from "react";
import { Eye, EyeOff, Lock } from "lucide-react";
import { addWorkflowItem, deleteWorkflowItem, reorderWorkflow, updateBuiltinField, updateWorkflowItem } from "@/app/actions/fields";
import { BUILTIN_FIELDS, CORE_STATUSES, WORKFLOW_COLORS, colorOf, type WorkflowItem } from "@/lib/workflow";
import { PriorityBars } from "./workflow-badges";
import { useWorkflow } from "./workflow-provider";

type List = "status" | "priority";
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

/**
 * Task fields › Statuses, Priorities and Built-in fields. Workspace-wide: every client board uses them.
 * Built-in statuses and priorities can be renamed, recoloured, reordered and (mostly) hidden; your own can also be removed.
 */
export function WorkflowAdmin() {
  const wf = useWorkflow();
  const editable = wf.raw.editable;
  return (
    <div className="space-y-6">
      {!editable && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Statuses, priorities and built-in field names need a one-time database update before they can be edited: run
          supabase/migrations/0013_editable_statuses.sql in the Supabase SQL Editor.
        </p>
      )}
      <section className="space-y-2">
        <h2 className="section-title">Statuses and priorities</h2>
        <p className="text-sm text-zinc-500">
          Renaming one renames it on every task. Hidden ones stay on the tasks that already have them but can&apos;t be picked.
        </p>
        <div className="grid gap-4 md:grid-cols-2">
          <WorkflowList
            list="status"
            title="Statuses"
            hint="The steps a post moves through, in order."
            items={wf.allStatuses.filter((s) => s.value !== "done")}
            disabled={!editable}
          />
          <WorkflowList
            list="priority"
            title="Priorities"
            hint="Most urgent first. The order sets the bars and how lists sort."
            items={wf.allPriorities}
            disabled={!editable}
          />
        </div>
      </section>
      <BuiltinFields disabled={!editable} />
    </div>
  );
}

function WorkflowList({ list, title, hint, items, disabled }: { list: List; title: string; hint: string; items: WorkflowItem[]; disabled: boolean }) {
  const { pending, error, run } = useRun();
  const [label, setLabel] = useState("");
  const wf = useWorkflow();
  const move = (i: number, by: number) => {
    const next = items.map((x) => x.value);
    const j = i + by;
    [next[i], next[j]] = [next[j], next[i]];
    run(() => reorderWorkflow(list, next));
  };
  return (
    <div className="card min-w-0 p-4">
      <h3 className="font-medium">{title}</h3>
      <p className="mb-3 text-xs text-zinc-500">{hint}</p>
      <div className="space-y-1">
        {items.map((item, i) => (
          <WorkflowRow
            key={`${item.value}-${item.label}-${item.color}`}
            list={list}
            item={item}
            bars={list === "priority" ? wf.priorityMeta(item.value).bars : undefined}
            disabled={disabled || pending}
            onUp={i > 0 ? () => move(i, -1) : undefined}
            onDown={i < items.length - 1 ? () => move(i, 1) : undefined}
            run={run}
          />
        ))}
      </div>
      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => addWorkflowItem(list, label), () => setLabel(""));
        }}
      >
        <input
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          maxLength={40}
          placeholder={list === "status" ? "Add a status, e.g. Shoot done" : "Add a priority"}
          className="input min-w-0 !py-1.5"
          disabled={disabled}
        />
        <button className="btn !py-1.5" disabled={disabled || pending || !label.trim()}>
          Add
        </button>
      </form>
      {error && <p className="mt-2 text-xs text-rose-600">{error}</p>}
    </div>
  );
}

function WorkflowRow({
  list,
  item,
  bars,
  disabled,
  onUp,
  onDown,
  run,
}: {
  list: List;
  item: WorkflowItem;
  bars?: number;
  disabled: boolean;
  onUp?: () => void;
  onDown?: () => void;
  run: ReturnType<typeof useRun>["run"];
}) {
  const [name, setName] = useState(item.label);
  const [colors, setColors] = useState(false);
  const c = colorOf(item.color);
  const core = list === "status" && CORE_STATUSES.has(item.value);
  return (
    <div className={`group flex items-center gap-2 rounded-lg px-1 py-1 hover:bg-zinc-50 ${item.hidden ? "opacity-60" : ""}`}>
      <div className="relative">
        <button
          type="button"
          disabled={disabled}
          onClick={() => setColors((v) => !v)}
          className={`chip ${c.chip} min-w-24 justify-start`}
          title="Change colour"
        >
          {bars !== undefined ? <PriorityBars bars={bars} /> : <span className={`chip-dot ${c.dot}`} />}
          {item.label}
        </button>
        {colors && (
          <div className="absolute left-0 z-20 mt-1 flex w-64 flex-wrap gap-1 rounded-lg border border-zinc-200 bg-white p-2 shadow-pop">
            {Object.entries(WORKFLOW_COLORS).map(([key, v]) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setColors(false);
                  run(() => updateWorkflowItem(list, item.value, { color: key }));
                }}
                className={`chip ${v.chip} ${key === item.color ? "ring-2" : ""}`}
              >
                <span className={`chip-dot ${v.dot}`} />
                {v.label}
              </button>
            ))}
          </div>
        )}
      </div>
      <input
        value={name}
        disabled={disabled}
        maxLength={40}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => name.trim() && name !== item.label && run(() => updateWorkflowItem(list, item.value, { label: name }))}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        aria-label={`Rename ${item.label}`}
        size={1}
        className="min-w-0 flex-1 rounded border border-transparent bg-transparent px-1.5 py-0.5 text-sm outline-none hover:border-zinc-200 focus:border-brand-400 focus:bg-white"
      />
      {item.hidden && <span className="text-[11px] font-medium text-zinc-500">Hidden</span>}
      <span className="flex items-center gap-0.5 text-zinc-400 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 max-md:opacity-100">
        <button type="button" disabled={disabled || !onUp} onClick={onUp} className="rounded px-1 hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-30" aria-label="Move up">
          ↑
        </button>
        <button type="button" disabled={disabled || !onDown} onClick={onDown} className="rounded px-1 hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-30" aria-label="Move down">
          ↓
        </button>
        {core ? (
          <span className="grid h-6 w-6 place-items-center" title="Part of the client approval flow, so it's always shown">
            <Lock className="h-3.5 w-3.5" />
          </span>
        ) : (
          <button
            type="button"
            disabled={disabled}
            onClick={() => run(() => updateWorkflowItem(list, item.value, { hidden: !item.hidden }))}
            className="grid h-6 w-6 place-items-center rounded hover:bg-zinc-100 hover:text-zinc-900"
            aria-label={item.hidden ? `Show ${item.label}` : `Hide ${item.label}`}
            title={item.hidden ? "Show" : "Hide"}
          >
            {item.hidden ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
          </button>
        )}
        {!item.builtin && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => confirm(`Remove "${item.label}"? This only works once no task uses it.`) && run(() => deleteWorkflowItem(list, item.value))}
            className="rounded px-1 hover:bg-rose-50 hover:text-rose-600"
            aria-label={`Remove ${item.label}`}
          >
            ×
          </button>
        )}
      </span>
    </div>
  );
}

function BuiltinFields({ disabled }: { disabled: boolean }) {
  const { pending, error, run } = useRun();
  const wf = useWorkflow();
  const hidden = new Set(wf.raw.hiddenBuiltins);
  return (
    <section className="space-y-2">
      <h2 className="section-title">Built-in fields</h2>
      <p className="text-sm text-zinc-500">
        Rename the fields every task has. Optional ones can be turned off on every board here, or for one client on its Fields tab.
      </p>
      <div className="card divide-y divide-zinc-100">
        {BUILTIN_FIELDS.map((f) => (
          <BuiltinRow
            key={`${f.key}-${wf.label(f.key, f.label)}`}
            fieldKey={f.key}
            original={f.label}
            current={wf.label(f.key, f.label)}
            optional={!!f.optional}
            on={!hidden.has(f.key)}
            disabled={disabled || pending}
            run={run}
          />
        ))}
      </div>
      {error && <p className="text-xs text-rose-600">{error}</p>}
    </section>
  );
}

function BuiltinRow({
  fieldKey,
  original,
  current,
  optional,
  on,
  disabled,
  run,
}: {
  fieldKey: string;
  original: string;
  current: string;
  optional: boolean;
  on: boolean;
  disabled: boolean;
  run: ReturnType<typeof useRun>["run"];
}) {
  const [name, setName] = useState(current);
  return (
    <div className="flex items-center gap-3 px-4 py-2">
      <input
        value={name}
        disabled={disabled}
        maxLength={40}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => name.trim() !== current && run(() => updateBuiltinField(fieldKey, { label: name }))}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        aria-label={`Rename ${original}`}
        placeholder={original}
        className={`min-w-0 flex-1 rounded border border-transparent bg-transparent px-1.5 py-1 text-sm outline-none hover:border-zinc-200 focus:border-brand-400 focus:bg-white ${on ? "" : "text-zinc-400"}`}
      />
      {current !== original && <span className="hidden text-xs text-zinc-400 sm:inline">was {original}</span>}
      {optional ? (
        <label className={`flex items-center gap-2 text-xs text-zinc-600 ${disabled ? "opacity-60" : "cursor-pointer"}`}>
          {on ? "On" : "Off"}
          <input
            type="checkbox"
            className="peer sr-only"
            checked={on}
            disabled={disabled}
            onChange={(e) => run(() => updateBuiltinField(fieldKey, { hidden: !e.target.checked }))}
          />
          <span className="relative h-5 w-9 shrink-0 rounded-full bg-zinc-300 transition after:absolute after:left-0.5 after:top-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:shadow after:transition peer-checked:bg-brand-600 peer-checked:after:translate-x-4 peer-focus-visible:ring-2 peer-focus-visible:ring-brand-500 peer-focus-visible:ring-offset-2" />
        </label>
      ) : (
        <span className="text-xs text-zinc-400">Always on</span>
      )}
    </div>
  );
}
